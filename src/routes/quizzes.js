const { registerEdit, checkEdit } = require('../middleware/edit');
const { enrolled, teaches } = require('../auth/scope');
const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, Quiz, QuizQuestion, QuizStart, QuizAttempt, Student, Enrollment, Group, Subject } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { AppError, sendError } = require('../utils/errors');

const router = express.Router();
router.use(requireFeature('quizzes'));

const createQuizSchema = z.object({
  group_id: z.coerce.number().int().positive(),
  subject_id: z.coerce.number().int().positive(),
  title: z.string().trim().min(2).max(200),
  time_limit_minutes: z.coerce.number().int().min(1).max(300).default(30),
  closes_at: z.string().optional().nullable(),
  show_results_after_close: z.boolean().optional().default(false),
  questions: z
    .array(
      z.object({
        question_type: z.enum(['mcq', 'short']).default('mcq'),
        prompt: z.string().trim().min(1),
        options: z.array(z.string()).optional().default([]),
        correct_option: z.string().trim().optional().default(''),
        marks: z.coerce.number().positive().default(1),
      }).refine((q) => q.correct_option && (q.question_type === 'short' || q.options.includes(q.correct_option)), {
        message: 'Provide the expected answer for each question',
      })
    )
    .min(1),
});

const attemptSchema = z.object({
  answers: z.record(z.string(), z.string()),
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const isAdmin = hasPermission(req.authUser.roles, 'users:manage');
    const isTeacher = hasPermission(req.authUser.roles, 'quizzes:manage');
    const where = {};

    let studentObj = null;
    if (!isAdmin) {
      if (isTeacher) {
        const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
        if (gIds.length === 0) return res.json({ items: [] });
        where.group_id = { [Op.in]: gIds };
      } else {
        studentObj = await Student.findOne({ where: { user_id: req.authUser.id } });
        if (!studentObj) return res.json({ items: [] });
        const enrs = await Enrollment.findAll({ where: { student_id: studentObj.id, status: 'active' } });
        const gIds = enrs.map((e) => e.group_id);
        if (gIds.length === 0) return res.json({ items: [] });
        where.group_id = { [Op.in]: gIds };
      }
    }

    const items = await Quiz.findAll({
      where,
      include: [
        { model: Group, as: 'group', attributes: ['id', 'name', 'section'] },
        { model: Subject, as: 'subject', attributes: ['id', 'name'] },
        {
          model: QuizQuestion,
          as: 'questions',
          attributes: isTeacher || isAdmin
            ? ['id', 'question_type', 'prompt', 'options_json', 'correct_option', 'marks']
            : ['id'],
        },
      ],
      order: [['id', 'DESC']],
    });

    let attemptMap = new Map();
    if (studentObj && items.length > 0) {
      const attempts = await QuizAttempt.findAll({
        where: { student_id: studentObj.id, quiz_id: { [Op.in]: items.map((q) => q.id) } },
        attributes: ['id', 'quiz_id', 'score', 'max_score', 'submitted_at'],
      });
      attemptMap = new Map(attempts.map((a) => [a.quiz_id, a]));
    }

    const locked = new Set();
    if (!studentObj && items.length) {
      for (const model of [QuizStart, QuizAttempt]) {
        const rows = await model.findAll({
          attributes: ['quiz_id'], group: ['quiz_id'], where: { quiz_id: items.map((q) => q.id) }, raw: true,
        });
        for (const row of rows) locked.add(row.quiz_id);
      }
    }
    const now = new Date();
    const out = items.map((q) => {
      const plain = q.toJSON();
      if (!studentObj) {
        plain.editable = !locked.has(q.id);
        plain.questions.sort((a, b) => a.id - b.id);
      }
      if (studentObj) {
        const att = attemptMap.get(q.id);
        if (att) {
          const resultsVisible = !q.show_results_after_close || !q.closes_at || now >= new Date(q.closes_at);
          plain.my_attempt = {
            id: att.id,
            submitted_at: att.submitted_at,
            max_score: att.max_score,
            score: resultsVisible ? att.score : null,
          };
        } else {
          plain.my_attempt = null;
        }
      }
      return plain;
    });

    return res.json({ items: out });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireAuth, requirePermission('quizzes:manage'), validateBody(createQuizSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    const isAdmin = hasPermission(req.authUser.roles, 'users:manage');
    if (!isAdmin) {
      const gIds = await getTeacherAssignedGroupIds(req.authUser.id);
      if (!gIds.includes(data.group_id)) {
        return sendError(res, 403, 'FORBIDDEN', 'You can only create quizzes for assigned groups');
      }
    }

    let createdQuiz;
    await sequelize.transaction(async (t) => {
      createdQuiz = await Quiz.create(
        {
          group_id: data.group_id,
          subject_id: data.subject_id,
          title: data.title,
          time_limit_minutes: data.time_limit_minutes,
          closes_at: data.closes_at ? new Date(data.closes_at) : null,
          show_results_after_close: data.show_results_after_close,
          created_by: req.authUser.id,
        },
        { transaction: t }
      );

      for (const q of data.questions) {
        await QuizQuestion.create(
          {
            quiz_id: createdQuiz.id,
            question_type: q.question_type,
            prompt: q.prompt,
            options_json: JSON.stringify(q.question_type === 'mcq' ? q.options : []),
            correct_option: q.correct_option || null,
            marks: q.marks,
          },
          { transaction: t }
        );
      }
    });

    return res.status(201).json({ item: createdQuiz, message: 'Quiz created' });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/start', requireAuth, requirePermission('quizzes:attempt'), async (req, res) => {
  const student = await Student.findOne({ where: { user_id: req.authUser.id } });
  const start = await sequelize.transaction({ type: 'IMMEDIATE' }, async (transaction) => {
    const quiz = await Quiz.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!quiz) throw new AppError(404, 'NOT_FOUND', 'Quiz not found');
    if (!student || !await enrolled(student.id, quiz.group_id)) throw new AppError(403, 'FORBIDDEN', 'Not enrolled');
    const where = { quiz_id: quiz.id, student_id: student.id };
    if (await QuizAttempt.count({ where, transaction })) throw new AppError(409, 'ALREADY_ATTEMPTED', 'Quiz already submitted');
    const deadline = Math.min(Date.now() + quiz.time_limit_minutes * 60000, quiz.closes_at?.getTime() ?? Infinity);
    if (deadline <= Date.now()) throw new AppError(400, 'QUIZ_CLOSED', 'Quiz closed');
    const [timer] = await QuizStart.findOrCreate({ where, defaults: { deadline: new Date(deadline) }, transaction });
    if (timer.deadline <= new Date()) throw new AppError(400, 'TIME_EXPIRED', 'Time expired');
    return timer;
  });
  const questions = await QuizQuestion.findAll({
    where: { quiz_id: start.quiz_id }, attributes: ['id', 'question_type', 'prompt', 'options_json', 'marks'], order: [['id', 'ASC']],
  });
  return res.json({ questions, deadline: start.deadline, remainingMs: start.deadline.getTime() - Date.now() });
});

router.post('/:id/attempt', requireAuth, requirePermission('quizzes:attempt'), validateBody(attemptSchema), async (req, res, next) => {
  try {
    const quiz = await Quiz.findByPk(req.params.id, { include: [{ model: QuizQuestion, as: 'questions' }] });
    if (!quiz) return sendError(res, 404, 'NOT_FOUND', 'Quiz not found');

    if (quiz.closes_at && new Date() > new Date(quiz.closes_at)) {
      return sendError(res, 400, 'QUIZ_CLOSED', 'This quiz is already closed');
    }

    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return sendError(res, 403, 'FORBIDDEN', 'Student profile not found');

    if (!await enrolled(stu.id, quiz.group_id)) return sendError(res, 403, 'FORBIDDEN', 'Not enrolled');
    const start = await QuizStart.findOne({ where: { quiz_id: quiz.id, student_id: stu.id } });
    if (!start) return sendError(res, 409, 'NOT_STARTED', 'Start the quiz first');
    if (Date.now() > start.deadline.getTime()) return sendError(res, 400, 'TIME_EXPIRED', 'Time expired');
    const existing = await QuizAttempt.findOne({ where: { quiz_id: quiz.id, student_id: stu.id } });
    if (existing) {
      return sendError(res, 409, 'ALREADY_ATTEMPTED', 'You have already submitted this quiz');
    }

    const answers = req.validatedBody.answers;
    let score = 0;
    let maxScore = 0;

    for (const q of quiz.questions) {
      if (q.question_type === 'short' && !q.correct_option) continue;
      maxScore += Number(q.marks);
      if (q.correct_option) {
        const studentAns = (answers[String(q.id)] || '').trim();
        const correct = q.question_type === 'short'
          ? studentAns.toLowerCase() === q.correct_option.trim().toLowerCase()
          : studentAns === q.correct_option.trim();
        if (correct) {
          score += Number(q.marks);
        }
      }
    }

    const attempt = await QuizAttempt.create({
      quiz_id: quiz.id,
      student_id: stu.id,
      answers_json: JSON.stringify(answers),
      score,
      max_score: maxScore,
    });

    const hideScore = quiz.show_results_after_close && quiz.closes_at && new Date() < new Date(quiz.closes_at);
    return res.status(201).json({
      attempt: {
        id: attempt.id,
        submitted_at: attempt.submitted_at,
        ...(hideScore ? { resultsHiddenUntil: quiz.closes_at } : { score: attempt.score, max_score: attempt.max_score }),
      },
      message: hideScore ? 'Quiz submitted. Results will be visible after closing time.' : 'Quiz submitted and scored.',
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id/my-attempt', requireAuth, requirePermission('quizzes:attempt'), async (req, res, next) => {
  try {
    const quiz = await Quiz.findByPk(req.params.id);
    if (!quiz) return sendError(res, 404, 'NOT_FOUND', 'Quiz not found');
    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return res.json({ attempt: null });

    const attempt = await QuizAttempt.findOne({ where: { quiz_id: quiz.id, student_id: stu.id } });
    if (!attempt) return res.json({ attempt: null });

    const hideScore = quiz.show_results_after_close && quiz.closes_at && new Date() < new Date(quiz.closes_at);
    return res.json({
      attempt: hideScore
        ? { id: attempt.id, submitted_at: attempt.submitted_at, resultsHiddenUntil: quiz.closes_at }
        : attempt,
    });
  } catch (err) {
    return next(err);
  }
});

registerEdit(router, '/:id', Quiz, createQuizSchema.omit({ group_id: true, subject_id: true })
  .extend({ closes_at: z.iso.datetime().nullable() }), {
  permission: 'quizzes:manage',
  owns: (user, row) => teaches(user, row.group_id),
  async prepare(row, fields, transaction) {
    const where = { quiz_id: row.id };
    checkEdit(!await QuizStart.count({ where, transaction }) && !await QuizAttempt.count({ where, transaction }),
      'This quiz has already been started');
    const current = await QuizQuestion.findAll({ where, order: [['id', 'ASC']], transaction });
    checkEdit(current.length === fields.questions.length, 'Quiz questions changed. Reload and try again');
    for (const [index, question] of fields.questions.entries()) {
      const { options, ...values } = question;
      await current[index].update({ ...values, options_json: JSON.stringify(options) }, { transaction });
    }
    delete fields.questions;
  },
});

module.exports = router;
