const express = require('express');
const { Op } = require('sequelize');
const { z } = require('zod');
const { sequelize, Quiz, QuizQuestion, QuizAttempt, Student, Enrollment, Group, Subject } = require('../db/models');
const { requireAuth, requirePermission, requireFeature } = require('../middleware/auth');
const { validateBody } = require('../middleware/validate');
const { hasPermission } = require('../auth/permissions');
const { getTeacherAssignedGroupIds } = require('../utils/pagination');
const { sendError } = require('../utils/errors');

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
      })
    )
    .min(1),
});

const attemptSchema = z.object({
  answers: z.record(z.string()),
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
            : ['id', 'question_type', 'prompt', 'options_json', 'marks'],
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

    const now = new Date();
    const out = items.map((q) => {
      const plain = q.toJSON();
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
            options_json: JSON.stringify(q.options || []),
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

router.post('/:id/attempt', requireAuth, requirePermission('quizzes:attempt'), validateBody(attemptSchema), async (req, res, next) => {
  try {
    const quiz = await Quiz.findByPk(req.params.id, { include: [{ model: QuizQuestion, as: 'questions' }] });
    if (!quiz) return sendError(res, 404, 'NOT_FOUND', 'Quiz not found');

    if (quiz.closes_at && new Date() > new Date(quiz.closes_at)) {
      return sendError(res, 400, 'QUIZ_CLOSED', 'This quiz is already closed');
    }

    const stu = await Student.findOne({ where: { user_id: req.authUser.id } });
    if (!stu) return sendError(res, 403, 'FORBIDDEN', 'Student profile not found');

    const existing = await QuizAttempt.findOne({ where: { quiz_id: quiz.id, student_id: stu.id } });
    if (existing) {
      return sendError(res, 409, 'ALREADY_ATTEMPTED', 'You have already submitted this quiz');
    }

    const answers = req.validatedBody.answers;
    let score = 0;
    let maxScore = 0;

    for (const q of quiz.questions) {
      maxScore += Number(q.marks);
      if (q.question_type === 'mcq' && q.correct_option) {
        const studentAns = (answers[String(q.id)] || '').trim();
        if (studentAns === q.correct_option.trim()) {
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

module.exports = router;
