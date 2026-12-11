const Quiz = require("../models/Quiz");
const Question = require("../models/Question");
const QuestionBank = require("../models/QuestionBank");
const QuizAssignment = require("../models/QuizAssignment");
const QuizAttempt = require("../models/QuizAttempt");
const Result = require("../models/Result");
const User = require("../models/User");
const xlsx = require("xlsx");
const fs = require("fs");
const { sendQuizAssignmentEmail } = require("../utils/emailService");
const {
  parseQuestionsCSV,
  generateQuestionTemplate,
} = require("../utils/bulkUpload");
const { parseQuizExcel } = require("../utils/excelParser");

// ============================================
// QUIZ MANAGEMENT (Own Quizzes Only)
// ============================================

// Get all quizzes created by this coordinator
exports.getMyQuizzes = async (req, res) => {
  try {
    const { status, page = 1, limit = 20, search } = req.query;

    const query = { coordinatorId: req.user._id };

    if (status) query.status = status;

    if (search) {
      query.$or = [
        { title: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }

    const skip = (page - 1) * limit;

    const quizzes = await Quiz.find(query)
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip(skip);

    const total = await Quiz.countDocuments(query);

    // Get stats for each quiz
    const quizzesWithStats = await Promise.all(
      quizzes.map(async (quiz) => {
        const assignmentCount = await QuizAssignment.countDocuments({
          quizId: quiz._id,
        });
        const attemptCount = await QuizAttempt.countDocuments({
          quizId: quiz._id,
        });
        const questionCount = await Question.countDocuments({
          quizId: quiz._id,
        });

        // Compute average score percentage for this quiz
        const scoreStats = await QuizAttempt.aggregate([
          { $match: { quizId: quiz._id, status: "submitted" } },
          {
            $group: {
              _id: null,
              avgPercentage: { $avg: "$percentage" },
            },
          },
        ]);

        return {
          ...quiz.toObject(),
          totalAttempts: attemptCount,
          averageScore: scoreStats[0]?.avgPercentage || 0,
          stats: {
            assignedTo: assignmentCount,
            totalAttempts: attemptCount,
            totalQuestions: questionCount,
          },
        };
      }),
    );

    res.status(200).json({
      success: true,
      count: quizzes.length,
      total,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      data: quizzesWithStats,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching quizzes",
      error: error.message,
    });
  }
};

// Get single quiz by ID (must be owned by coordinator)
exports.getMyQuizById = async (req, res) => {
  try {
    // Quiz already attached by checkQuizOwnership middleware
    const quiz = req.quiz;

    // Get questions for this quiz
    const questions = await Question.find({ quizId: quiz._id }).sort({
      orderNumber: 1,
    });

    // Get stats
    const assignmentCount = await QuizAssignment.countDocuments({
      quizId: quiz._id,
    });
    const attemptCount = await QuizAttempt.countDocuments({ quizId: quiz._id });

    res.status(200).json({
      success: true,
      data: {
        quiz,
        questions,
        stats: {
          assignedTo: assignmentCount,
          totalAttempts: attemptCount,
          totalQuestions: questions.length,
        },
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching quiz",
      error: error.message,
    });
  }
};

// Create new quiz
exports.createQuiz = async (req, res) => {
  try {
    const {
      title,
      description,
      subject,
      department,
      semester,
      totalMarks,
      passingMarks,
      durationMinutes,
      startTime,
      endTime,
      shuffleQuestions,
      shuffleOptions,
      maxAttempts,
      status,
    } = req.body;

    // Validate required fields
    if (
      !title ||
      !totalMarks ||
      !passingMarks ||
      !durationMinutes ||
      !startTime ||
      !endTime
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields",
      });
    }

    // Validate dates
    if (new Date(startTime) >= new Date(endTime)) {
      return res.status(400).json({
        success: false,
        message: "End time must be after start time",
      });
    }

    // Create quiz with coordinator ID
    const quiz = await Quiz.create({
      title,
      description,
      subject,
      department,
      semester,
      coordinatorId: req.user._id,
      totalMarks,
      passingMarks,
      durationMinutes,
      startTime,
      endTime,
      shuffleQuestions: shuffleQuestions || false,
      shuffleOptions: shuffleOptions || false,
      maxAttempts: maxAttempts || 1,
      status: status || "draft",
    });

    res.status(201).json({
      success: true,
      message: "Quiz created successfully",
      data: quiz,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error creating quiz",
      error: error.message,
    });
  }
};

// Update quiz (must be owned)
exports.updateQuiz = async (req, res) => {
  try {
    // Quiz already attached and verified by middleware
    const quiz = req.quiz;

    const {
      title,
      description,
      subject,
      department,
      semester,
      totalMarks,
      passingMarks,
      durationMinutes,
      startTime,
      endTime,
      shuffleQuestions,
      shuffleOptions,
      maxAttempts,
      status,
      isActive,
    } = req.body;

    // Don't allow editing if quiz is closed
    if (quiz.status === "closed") {
      return res.status(400).json({
        success: false,
        message: "Cannot edit a closed quiz",
      });
    }

    console.log("Updating quiz - Before:", {
      id: quiz._id,
      status: quiz.status,
      isActive: quiz.isActive,
    });

    // Update fields
    if (title) quiz.title = title;
    if (description !== undefined) quiz.description = description;
    if (subject !== undefined) quiz.subject = subject;
    if (department !== undefined) quiz.department = department;
    if (semester !== undefined) quiz.semester = semester;
    if (totalMarks) quiz.totalMarks = totalMarks;
    if (passingMarks) quiz.passingMarks = passingMarks;
    if (durationMinutes) quiz.durationMinutes = durationMinutes;
    if (startTime) quiz.startTime = startTime;
    if (endTime) quiz.endTime = endTime;
    if (shuffleQuestions !== undefined)
      quiz.shuffleQuestions = shuffleQuestions;
    if (shuffleOptions !== undefined) quiz.shuffleOptions = shuffleOptions;
    if (maxAttempts) quiz.maxAttempts = maxAttempts;
    if (status) quiz.status = status;
    if (status === "published" && isActive === undefined) {
      quiz.isActive = true;
    }
    if (isActive !== undefined) quiz.isActive = isActive;

    await quiz.save();

    console.log("Updating quiz - After:", {
      id: quiz._id,
      status: quiz.status,
      isActive: quiz.isActive,
    });

    res.status(200).json({
      success: true,
      message: "Quiz updated successfully",
      data: quiz,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error updating quiz",
      error: error.message,
    });
  }
};

// Delete quiz (must be owned)
exports.deleteQuiz = async (req, res) => {
  try {
    const quiz = req.quiz;

    // Check if quiz has attempts
    const attemptCount = await QuizAttempt.countDocuments({ quizId: quiz._id });

    if (attemptCount > 0) {
      return res.status(400).json({
        success: false,
        message:
          "Cannot delete quiz with existing attempts. Consider closing it instead.",
      });
    }

    // Delete related data
    await Question.deleteMany({ quizId: quiz._id });
    await QuizAssignment.deleteMany({ quizId: quiz._id });
    await quiz.deleteOne();

    res.status(200).json({
      success: true,
      message: "Quiz deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error deleting quiz",
      error: error.message,
    });
  }
};

// ============================================
// QUESTION MANAGEMENT
// ============================================

// Get questions for a quiz
exports.getQuestions = async (req, res) => {
  try {
    const quiz = req.quiz;
    const questions = await Question.find({ quizId: quiz._id }).sort({
      orderNumber: 1,
    });

    res.status(200).json({
      success: true,
      data: questions,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching questions",
      error: error.message,
    });
  }
};

// Add question to quiz
exports.addQuestion = async (req, res) => {
  try {
    const quiz = req.quiz;
    const {
      questionText,
      questionType,
      marks,
      options,
      correctAnswer,
      orderNumber,
    } = req.body;

    // Validate required fields
    if (!questionText?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Question text is required",
      });
    }

    if (!questionType) {
      return res.status(400).json({
        success: false,
        message: "Question type is required",
      });
    }

    if (!marks || marks <= 0) {
      return res.status(400).json({
        success: false,
        message: "Marks must be a positive number",
      });
    }

    // Validate options for MCQ/True-False questions
    if (
      (questionType === "mcq" ||
        questionType === "mcq_multiple" ||
        questionType === "true_false") &&
      (!options || options.length === 0)
    ) {
      return res.status(400).json({
        success: false,
        message: "Options are required for MCQ questions",
      });
    }

    // Get next order number if not provided
    let finalOrderNumber = orderNumber;
    if (!finalOrderNumber) {
      const lastQuestion = await Question.findOne({ quizId: quiz._id }).sort({
        orderNumber: -1,
      });
      finalOrderNumber = lastQuestion ? lastQuestion.orderNumber + 1 : 1;
    }

    // Create question
    const question = await Question.create({
      quizId: quiz._id,
      questionText: questionText.trim(),
      questionType,
      marks: parseFloat(marks),
      orderNumber: finalOrderNumber,
      options: options && Array.isArray(options) ? options : [],
      correctAnswer: correctAnswer || undefined,
    });

    res.status(201).json({
      success: true,
      message: "Question added successfully",
      data: question,
    });
  } catch (error) {
    console.error("Error adding question:", error);
    res.status(500).json({
      success: false,
      message: "Error adding question",
      error: error.message,
    });
  }
};

// Bulk add questions
exports.addBulkQuestions = async (req, res) => {
  try {
    const quiz = req.quiz;
    const { questions } = req.body;

    // Validate required fields
    if (!questions || !Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide an array of questions",
      });
    }

    // Validate each question
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if (!q.questionText?.trim()) {
        return res.status(400).json({
          success: false,
          message: `Question ${i + 1}: questionText is required`,
        });
      }
      if (!q.questionType) {
        return res.status(400).json({
          success: false,
          message: `Question ${i + 1}: questionType is required`,
        });
      }
      if (!q.marks || q.marks <= 0) {
        return res.status(400).json({
          success: false,
          message: `Question ${i + 1}: marks must be a positive number`,
        });
      }

      // Validate options for MCQ questions
      if (
        (q.questionType === "mcq" ||
          q.questionType === "mcq_multiple" ||
          q.questionType === "true_false") &&
        (!q.options || q.options.length === 0)
      ) {
        return res.status(400).json({
          success: false,
          message: `Question ${i + 1}: options are required for MCQ questions`,
        });
      }
    }

    // Create all questions
    const createdQuestions = await Question.insertMany(
      questions.map((q, index) => ({
        quizId: quiz._id,
        questionText: q.questionText.trim(),
        questionType: q.questionType,
        marks: parseFloat(q.marks),
        orderNumber: q.orderNumber || index + 1,
        options: q.options && Array.isArray(q.options) ? q.options : [],
        correctAnswer: q.correctAnswer || undefined,
      })),
    );

    res.status(201).json({
      success: true,
      message: `${createdQuestions.length} questions added successfully`,
      data: createdQuestions,
    });
  } catch (error) {
    console.error("Error adding bulk questions:", error);
    res.status(500).json({
      success: false,
      message: "Error adding bulk questions",
      error: error.message,
    });
  }
};

// Update question
exports.updateQuestion = async (req, res) => {
  try {
    const { questionId } = req.params;
    const quiz = req.quiz;

    const question = await Question.findOne({
      _id: questionId,
      quizId: quiz._id,
    });

    if (!question) {
      return res.status(404).json({
        success: false,
        message: "Question not found",
      });
    }

    const {
      questionText,
      questionType,
      marks,
      options,
      correctAnswer,
      orderNumber,
    } = req.body;

    if (questionText) question.questionText = questionText;
    if (questionType) question.questionType = questionType;
    if (marks) question.marks = marks;
    if (options) question.options = options;
    if (correctAnswer !== undefined) question.correctAnswer = correctAnswer;
    if (orderNumber) question.orderNumber = orderNumber;

    await question.save();

    res.status(200).json({
      success: true,
      message: "Question updated successfully",
      data: question,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error updating question",
      error: error.message,
    });
  }
};

// Delete question
exports.deleteQuestion = async (req, res) => {
  try {
    const { questionId } = req.params;
    const quiz = req.quiz;

    const question = await Question.findOneAndDelete({
      _id: questionId,
      quizId: quiz._id,
    });

    if (!question) {
      return res.status(404).json({
        success: false,
        message: "Question not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Question deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error deleting question",
      error: error.message,
    });
  }
};

// ============================================
// QUIZ ASSIGNMENT
// ============================================

// Assign quiz to students
exports.assignQuizToStudents = async (req, res) => {
  try {
    const quiz = req.quiz;
    const { studentIds } = req.body;

    if (!studentIds || !Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide an array of student IDs",
      });
    }

    // Verify all are valid students
    const students = await User.find({
      _id: { $in: studentIds },
      role: "student",
      isActive: true,
    });

    if (students.length !== studentIds.length) {
      return res.status(400).json({
        success: false,
        message: "Some student IDs are invalid or inactive",
      });
    }

    // Create assignments (skip duplicates)
    const assignments = [];
    for (const studentId of studentIds) {
      const existing = await QuizAssignment.findOne({
        quizId: quiz._id,
        studentId,
      });

      if (!existing) {
        const assignment = await QuizAssignment.create({
          quizId: quiz._id,
          studentId,
        });
        assignments.push(assignment);
      }
    }

    // Send email notifications to newly assigned students
    if (assignments.length > 0) {
      const assignedStudentIds = assignments.map((a) => a.studentId);
      const assignedStudents = students.filter((s) =>
        assignedStudentIds.includes(s._id.toString()),
      );

      assignedStudents.forEach(async (student) => {
        try {
          await sendQuizAssignmentEmail(
            student.email,
            student.fullName,
            quiz.title,
            quiz.startTime,
            quiz.endTime,
            quiz.durationMinutes,
          );
        } catch (emailError) {
          console.error(
            `Failed to send email to ${student.email}:`,
            emailError,
          );
        }
      });
    }

    res.status(201).json({
      success: true,
      message: `Quiz assigned to ${assignments.length} new student(s). Email notifications sent.`,
      data: assignments,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error assigning quiz",
      error: error.message,
    });
  }
};

// Get assigned students for a quiz
exports.getAssignedStudents = async (req, res) => {
  try {
    const quiz = req.quiz;

    const assignments = await QuizAssignment.find({
      quizId: quiz._id,
    }).populate("studentId", "fullName email studentId department");

    res.status(200).json({
      success: true,
      count: assignments.length,
      data: assignments,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching assigned students",
      error: error.message,
    });
  }
};

// Remove student assignment
exports.removeStudentAssignment = async (req, res) => {
  try {
    const quiz = req.quiz;
    const { studentId } = req.params;

    const assignment = await QuizAssignment.findOneAndDelete({
      quizId: quiz._id,
      studentId,
    });

    if (!assignment) {
      return res.status(404).json({
        success: false,
        message: "Assignment not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Student assignment removed successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error removing assignment",
      error: error.message,
    });
  }
};

// ============================================
// RESULTS & ANALYTICS (Own Quizzes Only)
// ============================================

// Get quiz results
exports.getQuizResults = async (req, res) => {
  try {
    const quiz = req.quiz;

    const attempts = await QuizAttempt.find({ quizId: quiz._id })
      .populate(
        "studentId",
        "fullName email studentId enrollmentNumber department",
      )
      .populate(
        "answers.questionId",
        "questionText questionType marks correctAnswer",
      )
      .sort({ submittedAt: -1 });

    // Ensure studentId is included in response
    const enrichedAttempts = attempts.map((attempt) => {
      const attemptObj = attempt.toObject();
      if (attemptObj.studentId) {
        // If studentId field is empty but enrollmentNumber exists, use that
        if (
          !attemptObj.studentId.studentId &&
          attemptObj.studentId.enrollmentNumber
        ) {
          attemptObj.studentId.studentId =
            attemptObj.studentId.enrollmentNumber;
        }
      }
      return attemptObj;
    });

    res.status(200).json({
      success: true,
      count: enrichedAttempts.length,
      data: enrichedAttempts,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching quiz results",
      error: error.message,
    });
  }
};

// Grade short-answer responses for a submitted attempt
exports.gradeQuizAttempt = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { grades } = req.body;

    if (!Array.isArray(grades) || grades.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Provide marks for at least one short-answer response",
      });
    }

    const attempt = await QuizAttempt.findOne({
      _id: attemptId,
      quizId: req.quiz._id,
      status: { $in: ["submitted", "evaluated"] },
    });

    if (!attempt) {
      return res.status(404).json({
        success: false,
        message: "Submitted quiz attempt not found",
      });
    }

    const questions = await Question.find({ quizId: req.quiz._id }).select(
      "questionType marks",
    );
    const questionMap = new Map(
      questions.map((question) => [question._id.toString(), question]),
    );
    const responseMap = new Map(
      attempt.answers.map((answer) => [answer.questionId.toString(), answer]),
    );
    const shortAnswerIds = new Set(
      attempt.answers
        .filter(
          (answer) =>
            questionMap.get(answer.questionId.toString())?.questionType ===
            "short_answer",
        )
        .map((answer) => answer.questionId.toString()),
    );

    const submittedGrades = new Map();
    for (const grade of grades) {
      if (!grade || typeof grade !== "object") {
        return res.status(400).json({
          success: false,
          message: "Each grade must include a question ID and marks",
        });
      }

      const questionId = String(grade.questionId || "");
      const question = questionMap.get(questionId);
      if (
        !question ||
        question.questionType !== "short_answer" ||
        !shortAnswerIds.has(questionId)
      ) {
        return res.status(400).json({
          success: false,
          message: "A grade references an invalid short-answer response",
        });
      }

      const marks = Number(grade.marksObtained);
      if (
        grade.marksObtained === null ||
        grade.marksObtained === "" ||
        !Number.isFinite(marks) ||
        marks < 0 ||
        marks > question.marks
      ) {
        return res.status(400).json({
          success: false,
          message: `Marks must be between 0 and ${question.marks}`,
        });
      }

      if (submittedGrades.has(questionId)) {
        return res.status(400).json({
          success: false,
          message: "A short-answer response can only be graded once per request",
        });
      }
      submittedGrades.set(questionId, marks);
    }

    if (
      submittedGrades.size !== shortAnswerIds.size ||
      [...shortAnswerIds].some((questionId) => !submittedGrades.has(questionId))
    ) {
      return res.status(400).json({
        success: false,
        message: "Provide marks for every short-answer response",
      });
    }

    for (const [questionId, marks] of submittedGrades) {
      const answer = responseMap.get(questionId);
      const question = questionMap.get(questionId);
      answer.marksObtained = marks;
      answer.isCorrect = marks === question.marks;
      answer.isGraded = true;
    }

    const totalScore = attempt.answers.reduce(
      (total, answer) => total + (answer.marksObtained || 0),
      0,
    );
    const percentage =
      req.quiz.totalMarks > 0
        ? (totalScore / req.quiz.totalMarks) * 100
        : 0;
    const correctAnswers = attempt.answers.filter(
      (answer) => answer.isCorrect === true,
    ).length;
    const incorrectAnswers = attempt.answers.filter(
      (answer) => answer.isCorrect === false,
    ).length;
    const answeredQuestionIds = new Set(
      attempt.answers.map((answer) => answer.questionId.toString()),
    );
    const unanswered = questions.filter((question) => {
      const answer = responseMap.get(question._id.toString());
      return (
        !answeredQuestionIds.has(question._id.toString()) ||
        (question.questionType === "short_answer" &&
          !answer?.textAnswer?.trim())
      );
    }).length;

    attempt.totalScore = totalScore;
    attempt.percentage = percentage;
    await attempt.save();

    await Result.findOneAndUpdate(
      { attemptId: attempt._id },
      {
        $set: {
          quizId: req.quiz._id,
          studentId: attempt.studentId,
          totalScore,
          maxScore: req.quiz.totalMarks,
          percentage,
          isPassed: totalScore >= req.quiz.passingMarks,
          passingMarks: req.quiz.passingMarks,
          correctAnswers,
          incorrectAnswers,
          unanswered,
          timeTaken: Math.floor(
            (attempt.submittedAt - attempt.startedAt) / 1000,
          ),
          submittedAt: attempt.submittedAt,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    res.status(200).json({
      success: true,
      message: "Short-answer responses graded successfully",
      data: {
        attemptId: attempt._id,
        totalScore,
        percentage,
        isPassed: totalScore >= req.quiz.passingMarks,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error grading short-answer responses",
      error: error.message,
    });
  }
};

// Get quiz analytics
exports.getQuizAnalytics = async (req, res) => {
  try {
    const quiz = req.quiz;

    const totalAssignments = await QuizAssignment.countDocuments({
      quizId: quiz._id,
    });
    const totalAttempts = await QuizAttempt.countDocuments({
      quizId: quiz._id,
    });
    const submittedAttempts = await QuizAttempt.countDocuments({
      quizId: quiz._id,
      status: "submitted",
    });

    // Score statistics
    const scoreStats = await QuizAttempt.aggregate([
      { $match: { quizId: quiz._id, status: "submitted" } },
      {
        $group: {
          _id: null,
          avgScore: { $avg: "$totalScore" },
          maxScore: { $max: "$totalScore" },
          minScore: { $min: "$totalScore" },
          avgPercentage: { $avg: "$percentage" },
        },
      },
    ]);

    // Pass/fail count
    const passCount = await QuizAttempt.countDocuments({
      quizId: quiz._id,
      status: "submitted",
      totalScore: { $gte: quiz.passingMarks },
    });

    const failCount = submittedAttempts - passCount;

    res.status(200).json({
      success: true,
      data: {
        quiz: {
          title: quiz.title,
          totalMarks: quiz.totalMarks,
          passingMarks: quiz.passingMarks,
        },
        assignments: {
          total: totalAssignments,
        },
        attempts: {
          total: totalAttempts,
          submitted: submittedAttempts,
          inProgress: totalAttempts - submittedAttempts,
        },
        scores: scoreStats[0] || {
          avgScore: 0,
          maxScore: 0,
          minScore: 0,
          avgPercentage: 0,
        },
        passFailStats: {
          passed: passCount,
          failed: failCount,
          passRate:
            submittedAttempts > 0
              ? ((passCount / submittedAttempts) * 100).toFixed(2)
              : 0,
        },
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching quiz analytics",
      error: error.message,
    });
  }
};

// Get overall coordinator analytics
exports.getMyAnalytics = async (req, res) => {
  try {
    const coordinatorId = req.user._id;

    const totalQuizzes = await Quiz.countDocuments({ coordinatorId });
    const publishedQuizzes = await Quiz.countDocuments({
      coordinatorId,
      status: "published",
    });
    const draftQuizzes = await Quiz.countDocuments({
      coordinatorId,
      status: "draft",
    });

    // Get all quiz IDs and quiz details (for pass/fail calculation)
    const quizzes = await Quiz.find({ coordinatorId }).select("_id passingMarks");
    const quizIdArray = quizzes.map((q) => q._id);

    const totalAssignments = await QuizAssignment.countDocuments({
      quizId: { $in: quizIdArray },
    });
    const totalAttempts = await QuizAttempt.countDocuments({
      quizId: { $in: quizIdArray },
    });

    // Score statistics across all submitted attempts
    const scoreStats = await QuizAttempt.aggregate([
      { $match: { quizId: { $in: quizIdArray }, status: "submitted" } },
      {
        $group: {
          _id: null,
          avgScore: { $avg: "$totalScore" },
          maxScore: { $max: "$totalScore" },
          minScore: { $min: "$totalScore" },
          avgPercentage: { $avg: "$percentage" },
        },
      },
    ]);

    // Pass/fail count - need to check each attempt against its quiz's passingMarks
    const passingMarksMap = {};
    quizzes.forEach((q) => {
      passingMarksMap[q._id.toString()] = q.passingMarks || 0;
    });

    const submittedAttempts = await QuizAttempt.find({
      quizId: { $in: quizIdArray },
      status: "submitted",
    }).select("quizId totalScore");

    let passCount = 0;
    let failCount = 0;
    submittedAttempts.forEach((attempt) => {
      const passingMarks = passingMarksMap[attempt.quizId.toString()] || 0;
      if (attempt.totalScore >= passingMarks) {
        passCount++;
      } else {
        failCount++;
      }
    });

    res.status(200).json({
      success: true,
      data: {
        quizzes: {
          total: totalQuizzes,
          published: publishedQuizzes,
          draft: draftQuizzes,
        },
        assignments: {
          total: totalAssignments,
        },
        attempts: {
          total: totalAttempts,
          passed: passCount,
          failed: failCount,
        },
        scores: scoreStats[0] || {
          avgScore: 0,
          maxScore: 0,
          minScore: 0,
          avgPercentage: 0,
        },
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching analytics",
      error: error.message,
    });
  }
};

// ============================================
// QUESTION BANK
// ============================================

// Get all questions from personal question bank
exports.getQuestionBank = async (req, res) => {
  try {
    const { subject, topic, difficulty, page = 1, limit = 20 } = req.query;

    const query = { coordinatorId: req.user._id };

    if (subject) query.subject = subject;
    if (topic) query.topic = topic;
    if (difficulty) query.difficulty = difficulty;

    const skip = (page - 1) * limit;

    const questions = await QuestionBank.find(query)
      .sort({ createdAt: -1 })
      .limit(parseInt(limit))
      .skip(skip);

    const total = await QuestionBank.countDocuments(query);

    res.status(200).json({
      success: true,
      count: questions.length,
      total,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      data: questions,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching question bank",
      error: error.message,
    });
  }
};

// Add question to personal bank
exports.addToQuestionBank = async (req, res) => {
  try {
    const {
      questionText,
      questionType,
      subject,
      topic,
      difficulty,
      tags,
      options,
      correctAnswer,
    } = req.body;

    if (!questionText || !questionType || !subject) {
      return res.status(400).json({
        success: false,
        message: "Please provide questionText, questionType, and subject",
      });
    }

    const question = await QuestionBank.create({
      coordinatorId: req.user._id,
      questionText,
      questionType,
      subject,
      topic,
      difficulty: difficulty || "medium",
      tags: tags || [],
      options: options || [],
      correctAnswer,
    });

    res.status(201).json({
      success: true,
      message: "Question added to bank",
      data: question,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error adding question to bank",
      error: error.message,
    });
  }
};

// Delete question from bank
exports.deleteFromQuestionBank = async (req, res) => {
  try {
    const question = await QuestionBank.findOneAndDelete({
      _id: req.params.questionId,
      coordinatorId: req.user._id,
    });

    if (!question) {
      return res.status(404).json({
        success: false,
        message: "Question not found in your bank",
      });
    }

    res.status(200).json({
      success: true,
      message: "Question deleted from bank",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error deleting question",
      error: error.message,
    });
  }
};

// ============================================
// STUDENT LIST
// ============================================

// Get all students
exports.getAllStudents = async (req, res) => {
  try {
    const { department, page = 1, limit = 1000, search } = req.query;

    const query = { role: "student", isActive: true };

    if (department) query.department = department;

    if (search) {
      query.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { studentId: { $regex: search, $options: "i" } },
      ];
    }

    const skip = (page - 1) * limit;

    const students = await User.find(query)
      .select("fullName email studentId enrollmentNumber department semester batch primaryGroup")
      .populate("primaryGroup", "name")
      .sort({ email: 1 })
      .limit(parseInt(limit))
      .skip(skip);

    const total = await User.countDocuments(query);

    res.status(200).json({
      success: true,
      count: students.length,
      total,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      data: students,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Error fetching students",
      error: error.message,
    });
  }
};

// ============================================
// BULK OPERATIONS
// ============================================

// Upload quiz from Excel file
exports.uploadQuizExcel = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload an Excel file",
      });
    }

    const {
      title,
      description,
      startTime,
      endTime,
      duration,
      passingMarks,
      maxAttempts,
      shuffleQuestions,
      shuffleOptions,
      status,
    } = req.body;

    // Validate required fields
    if (!title || !duration || !startTime || !endTime) {
      // Clean up uploaded file
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(400).json({
        success: false,
        message:
          "Please provide all required fields (title, duration, startTime, endTime)",
      });
    }

    // Validate dates
    if (new Date(startTime) >= new Date(endTime)) {
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(400).json({
        success: false,
        message: "End time must be after start time",
      });
    }

    // Parse Excel file
    let questions;
    try {
      console.log("🔄 A. Starting Excel parsing...");
      questions = parseQuizExcel(req.file.path);
      console.log("✅ B. Parsed questions count:", questions.length);
      if (questions.length > 0) {
        console.log(
          "📝 C. First question structure:",
          JSON.stringify(questions[0], null, 2),
        );
      }
    } catch (parseError) {
      console.error("❌ Parse error:", parseError);
      // Clean up uploaded file
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(400).json({
        success: false,
        message: parseError.message,
      });
    }

    if (!questions || questions.length === 0) {
      console.log("⚠️ No questions found in Excel");
      // Clean up uploaded file
      if (fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      return res.status(400).json({
        success: false,
        message: "No questions found in Excel file",
      });
    }

    // Calculate total marks
    const totalMarks = questions.reduce((sum, q) => sum + q.marks, 0);
    const calculatedPassingMarks = passingMarks || Math.floor(totalMarks * 0.4);

    // Create quiz
    console.log("📦 D. Creating quiz document...");
    const quiz = await Quiz.create({
      title,
      description:
        description ||
        `Quiz imported from Excel with ${questions.length} questions`,
      startTime,
      endTime,
      durationMinutes: parseInt(duration),
      totalMarks,
      passingMarks: parseInt(calculatedPassingMarks),
      status: status || "published",
      coordinatorId: req.user._id,
      maxAttempts: parseInt(maxAttempts) || 1,
      shuffleQuestions: shuffleQuestions === "true",
      shuffleOptions: shuffleOptions === "true",
      isActive: status === "published" || status === undefined ? true : false,
    });

    console.log("✅ E. Quiz created with ID:", quiz._id);

    // Add questions to quiz
    const questionsToSave = questions.map((q) => ({
      ...q,
      quizId: quiz._id,
      coordinatorId: req.user._id,
    }));

    console.log("📚 F. Adding questions to quiz...");
    const savedQuestions = await Question.insertMany(questionsToSave);
    console.log("✅ G. Questions saved:", savedQuestions.length);

    // Clean up uploaded file
    if (fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    res.status(201).json({
      success: true,
      message: `Quiz created successfully with ${savedQuestions.length} questions`,
      data: {
        quiz,
        questionsCount: savedQuestions.length,
        totalMarks,
      },
    });
  } catch (error) {
    // Clean up uploaded file on error
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    console.error("Quiz Excel upload error:", error);
    res.status(500).json({
      success: false,
      message: "Error creating quiz from Excel: " + error.message,
    });
  }
};

// ============================================
// BULK UPLOAD QUESTIONS
// ============================================

// Bulk upload questions from CSV
exports.bulkUploadQuestions = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload a CSV file",
      });
    }

    const result = await parseQuestionsCSV(req.file.path);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: "Validation errors found",
        errors: result.errors,
      });
    }

    // Add coordinatorId to all questions and save to question bank
    const savedQuestions = await QuestionBank.insertMany(
      result.questions.map((q) => ({
        ...q,
        coordinatorId: req.user._id,
      })),
    );

    res.status(201).json({
      success: true,
      message: `Successfully uploaded ${savedQuestions.length} questions to your question bank`,
      data: {
        totalUploaded: savedQuestions.length,
        questions: savedQuestions,
      },
    });
  } catch (error) {
    console.error("Bulk upload error:", error);
    res.status(500).json({
      success: false,
      message: "Error uploading questions: " + error.message,
    });
  }
};

// Download question template CSV
exports.downloadQuestionTemplate = async (req, res) => {
  try {
    const template = generateQuestionTemplate();

    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=question_template.csv",
    );
    res.send(template);
  } catch (error) {
    console.error("Template download error:", error);
    res.status(500).json({
      success: false,
      message: "Error generating template: " + error.message,
    });
  }
};

// ============================================
// PROFILE MANAGEMENT
// ============================================

// Get coordinator profile
exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.json({
      success: true,
      data: user,
    });
  } catch (error) {
    console.error("Get profile error:", error);
    res.status(500).json({
      success: false,
      message: "Error fetching profile: " + error.message,
    });
  }
};

// Update coordinator profile
exports.updateProfile = async (req, res) => {
  try {
    const allowedUpdates = [
      "fullName",
      "phone",
      "department",
      "designation",
      "bio",
    ];
    const updates = {};

    // Only allow certain fields to be updated
    Object.keys(req.body).forEach((key) => {
      if (allowedUpdates.includes(key)) {
        updates[key] = req.body[key];
      }
    });

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true,
    }).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.json({
      success: true,
      message: "Profile updated successfully",
      data: user,
    });
  } catch (error) {
    console.error("Update profile error:", error);
    res.status(400).json({
      success: false,
      message: "Error updating profile: " + error.message,
    });
  }
};

module.exports = exports;
