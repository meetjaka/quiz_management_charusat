import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Layout from "../../components/Layout";
import Timer from "../../components/Timer";
import ConfirmDialog from "../../components/ConfirmDialog";
import { showToast } from "../../utils/toast";
import apiClient from "../../api";

const QuizAttempt = () => {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const startAttemptCalled = useRef(false);

  const [quiz, setQuiz] = useState(null);
  const [attemptId, setAttemptId] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [startTime, setStartTime] = useState(null);
  const [durationMinutes, setDurationMinutes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);

  // Start quiz attempt (ref guard prevents double-invocation in StrictMode)
  useEffect(() => {
    if (startAttemptCalled.current) return;
    startAttemptCalled.current = true;
    startAttempt();
  }, [quizId]);

  // Track tab switches
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden && attemptId) {
        reportTabSwitch();
      }
    };

    const handleBeforeUnload = (e) => {
      if (attemptId && !submitting) {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [attemptId, submitting]);

  const startAttempt = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await apiClient.post(`/student/quizzes/${quizId}/start`);
      const { attempt, quiz, questions } = response.data.data;

      setAttemptId(attempt._id);
      setQuiz(quiz);
      setQuestions(questions);
      setAnswers(
        (attempt.answers || []).reduce((savedAnswers, answer) => {
          const question = questions.find(
            (item) => String(item._id) === String(answer.questionId),
          );
          const value =
            question?.questionType === "mcq_multiple"
              ? answer.selectedOptionIds?.length
                ? answer.selectedOptionIds
                : answer.selectedOptionId
                  ? [answer.selectedOptionId]
                  : []
              : answer.textAnswer ?? answer.selectedOptionId;
          if (value !== undefined && value !== null) {
            savedAnswers[answer.questionId] = value;
          }
          return savedAnswers;
        }, {}),
      );
      setStartTime(new Date(attempt.startedAt));
      setDurationMinutes(quiz.durationMinutes || 60);
      setError(null);
      showToast.success("Quiz started! Good luck!");
    } catch (err) {
      const errorMessage =
        err.response?.data?.message || "Failed to start quiz";

      // Check if it's a max attempts reached error
      if (
        errorMessage.includes("Maximum attempts") ||
        errorMessage.includes("already attempted") ||
        errorMessage.includes("duplicate key")
      ) {
        setError(
          "You have reached the maximum number of attempts for this quiz. Please check your results page or contact your instructor if this is an error.",
        );
      } else {
        setError(errorMessage);
      }
      showToast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const reportTabSwitch = async () => {
    try {
      await apiClient.post(`/student/attempts/${attemptId}/tab-switch`);
      setTabSwitchCount((prev) => prev + 1);
      showToast.warning("Tab switching detected! This has been logged.");
    } catch (err) {
      console.error("Error reporting tab switch:", err);
    }
  };

  const handleAnswerChange = async (questionId, selectedOptionId) => {
    setAnswers((prev) => ({ ...prev, [questionId]: selectedOptionId }));

    // Save answer to backend
    try {
      await apiClient.put(`/student/attempts/${attemptId}/answer`, {
        questionId,
        selectedOptionId,
      });
    } catch (err) {
      showToast.error("Failed to save answer. Please try again.");
      console.error("Error saving answer:", err);
    }
  };

  const handleMultipleAnswerChange = async (
    questionId,
    selectedOptionId,
    checked,
  ) => {
    const currentSelections = Array.isArray(answers[questionId])
      ? answers[questionId]
      : [];
    const selectedOptionIds = checked
      ? [...currentSelections, selectedOptionId]
      : currentSelections.filter((id) => id !== selectedOptionId);

    setAnswers((prev) => ({ ...prev, [questionId]: selectedOptionIds }));

    try {
      await apiClient.put(`/student/attempts/${attemptId}/answer`, {
        questionId,
        selectedOptionIds,
      });
    } catch (err) {
      showToast.error("Failed to save answer. Please try again.");
      console.error("Error saving answer:", err);
    }
  };

  const handleTextAnswerChange = async (questionId, textAnswer) => {
    setAnswers((prev) => ({ ...prev, [questionId]: textAnswer }));

    try {
      await apiClient.put(`/student/attempts/${attemptId}/answer`, {
        questionId,
        textAnswer,
      });
    } catch (err) {
      showToast.error("Failed to save answer. Please try again.");
      console.error("Error saving answer:", err);
    }
  };

  const handleTimeUp = useCallback(() => {
    showToast.warning("Time is up! Submitting quiz automatically...");
    handleSubmit(true);
  }, [attemptId]);

  const handleSubmit = async (autoSubmit = false) => {
    if (submitting) return;

    if (!autoSubmit && !showSubmitDialog) {
      setShowSubmitDialog(true);
      return;
    }

    try {
      setSubmitting(true);
      await apiClient.post(`/student/attempts/${attemptId}/submit`);
      showToast.success("Quiz submitted successfully!");
      navigate("/student/results", {
        state: { message: "Quiz submitted successfully!" },
      });
    } catch (err) {
      const errorMsg = err.response?.data?.message || "Failed to submit quiz";
      setError(errorMsg);
      showToast.error(errorMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  const isAnswerProvided = (answer) => {
    if (Array.isArray(answer)) return answer.length > 0;
    if (typeof answer === "string") return answer.trim().length > 0;
    return answer !== null && answer !== undefined;
  };

  const getAnsweredCount = () => {
    return Object.values(answers).filter(isAnswerProvided).length;
  };

  if (loading) {
    return (
      <Layout title="Quiz Attempt">
        <div className="flex items-center justify-center py-12">
          <div className="text-center">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-brand-600"></div>
            <p className="mt-4 text-secondary-600">Loading quiz...</p>
          </div>
        </div>
      </Layout>
    );
  }

  if (error) {
    return (
      <Layout title="Quiz Attempt">
        <div className="max-w-2xl mx-auto">
          <div className="bg-danger-50 border border-danger-200 rounded-lg p-6">
            <h2 className="text-xl font-bold text-danger-800 mb-2">Error</h2>
            <p className="text-danger-700">{error}</p>
            <button
              onClick={() => navigate("/student/quizzes")}
              className="mt-4 px-4 py-2 bg-danger-600 text-white rounded-lg hover:bg-danger-700"
            >
              Back to Quizzes
            </button>
          </div>
        </div>
      </Layout>
    );
  }

  if (!quiz || !questions.length) {
    return (
      <Layout title="Quiz Attempt">
        <div className="text-center py-12">
          <p className="text-secondary-600">No questions available</p>
        </div>
      </Layout>
    );
  }

  const currentQ = questions[currentQuestion];
  const isLastQuestion = currentQuestion === questions.length - 1;

  return (
    <Layout title={quiz?.title || "Quiz Attempt"}>
      {/* Timer Component */}
      {startTime && durationMinutes && (
        <Timer
          durationMinutes={durationMinutes}
          onTimeUp={handleTimeUp}
          startTime={startTime}
        />
      )}

      {/* Confirm Submit Dialog */}
      <ConfirmDialog
        isOpen={showSubmitDialog}
        onClose={() => setShowSubmitDialog(false)}
        onConfirm={() => handleSubmit(false)}
        title="Submit Quiz?"
        message={`You have answered ${getAnsweredCount()} out of ${questions.length} questions. Are you sure you want to submit? You cannot change answers after submission.`}
        confirmText="Submit Quiz"
        cancelText="Continue Quiz"
        type="warning"
      />

      {/* Fixed Header */}
      <div className="bg-white shadow-card-hover border-b border-secondary-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-xl font-bold text-secondary-900">{quiz?.title}</h1>
              <p className="text-sm text-secondary-600">
                Question {currentQuestion + 1} of {questions.length}
              </p>
            </div>
            <div className="flex items-center space-x-6">
              {tabSwitchCount > 0 && (
                <div className="text-right">
                  <p className="text-sm text-danger-600">Tab Switches</p>
                  <p className="text-2xl font-bold text-danger-600">
                    {tabSwitchCount}
                  </p>
                </div>
              )}
              <div className="text-right">
                <p className="text-sm text-secondary-600">Answered</p>
                <p className="text-2xl font-bold text-success-600">
                  {getAnsweredCount()}/{questions.length}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Question Panel */}
          <div className="lg:col-span-3">
            <div className="bg-white rounded-lg shadow-card-hover p-6">
              {/* Question Text */}
              <div className="mb-6">
                <div className="flex items-start">
                  <span className="bg-brand-600 text-white rounded-full w-8 h-8 flex items-center justify-center font-bold mr-3 flex-shrink-0">
                    {currentQuestion + 1}
                  </span>
                  <p className="text-lg text-secondary-900 flex-1">
                    {currentQ?.questionText}
                  </p>
                </div>
              </div>

              {currentQ?.questionType === "mcq_multiple" ? (
                <div className="space-y-3 mb-6">
                  <p className="text-sm text-secondary-600">
                    Select all that apply.
                  </p>
                  {currentQ?.options?.map((option, index) => {
                    const label = String.fromCharCode(65 + index);
                    const selectedOptions = Array.isArray(
                      answers[currentQ._id],
                    )
                      ? answers[currentQ._id]
                      : [];
                    return (
                      <label
                        key={option._id}
                        className={`flex items-start p-4 border-2 rounded-lg cursor-pointer transition-all ${
                          selectedOptions.includes(option._id)
                            ? "border-brand-500 bg-brand-50"
                            : "border-secondary-200 hover:border-brand-300 hover:bg-secondary-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedOptions.includes(option._id)}
                          onChange={(event) =>
                            handleMultipleAnswerChange(
                              currentQ._id,
                              option._id,
                              event.target.checked,
                            )
                          }
                          className="mt-1 h-4 w-4 text-brand-600 focus:ring-brand-500 rounded"
                        />
                        <div className="ml-3">
                          <span className="font-semibold text-secondary-700 mr-2">
                            {label}.
                          </span>
                          <span className="text-secondary-900">
                            {option.text}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              ) : currentQ?.questionType === "short_answer" ? (
                <div className="mb-6">
                  <label
                    htmlFor={`short-answer-${currentQ._id}`}
                    className="block text-sm font-medium text-secondary-700 mb-2"
                  >
                    Your answer
                  </label>
                  <textarea
                    id={`short-answer-${currentQ._id}`}
                    value={answers[currentQ._id] || ""}
                    onChange={(event) =>
                      handleTextAnswerChange(currentQ._id, event.target.value)
                    }
                    rows={5}
                    placeholder="Type your answer here..."
                    className="w-full p-3 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>
              ) : (
                <div className="space-y-3 mb-6">
                  {currentQ?.options?.map((option, index) => {
                    const label = String.fromCharCode(65 + index); // A, B, C, D...
                    return (
                      <label
                        key={option._id}
                        className={`flex items-start p-4 border-2 rounded-lg cursor-pointer transition-all ${
                          answers[currentQ?._id] === option._id
                            ? "border-brand-500 bg-brand-50"
                            : "border-secondary-200 hover:border-brand-300 hover:bg-secondary-50"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`question-${currentQ?._id}`}
                          value={option._id}
                          checked={answers[currentQ?._id] === option._id}
                          onChange={() =>
                            handleAnswerChange(currentQ?._id, option._id)
                          }
                          className="mt-1 h-4 w-4 text-brand-600 focus:ring-brand-500"
                        />
                        <div className="ml-3">
                          <span className="font-semibold text-secondary-700 mr-2">
                            {label}.
                          </span>
                          <span className="text-secondary-900">
                            {option.text}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              {/* Navigation Buttons */}
              <div className="flex justify-between items-center pt-6 border-t border-secondary-200">
                <button
                  onClick={() =>
                    setCurrentQuestion((prev) => Math.max(0, prev - 1))
                  }
                  disabled={currentQuestion === 0}
                  className="px-6 py-2 bg-secondary-200 text-secondary-700 rounded-lg hover:bg-secondary-300 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  ← Previous
                </button>

                {isLastQuestion ? (
                  <button
                    onClick={() => handleSubmit(false)}
                    disabled={submitting}
                    className="px-6 py-2 bg-success-600 text-white rounded-lg hover:bg-success-700 disabled:opacity-50"
                  >
                    {submitting ? "Submitting..." : "Submit Quiz"}
                  </button>
                ) : (
                  <button
                    onClick={() =>
                      setCurrentQuestion((prev) =>
                        Math.min(questions.length - 1, prev + 1),
                      )
                    }
                    className="px-6 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700"
                  >
                    Next →
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Question Navigator */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-lg shadow-card-hover p-4 sticky top-24">
              <h3 className="font-bold text-secondary-900 mb-4">
                Question Navigator
              </h3>
              <div className="grid grid-cols-4 gap-2">
                {questions.map((q, index) => (
                  <button
                    key={q._id}
                    onClick={() => setCurrentQuestion(index)}
                    className={`w-full aspect-square rounded-lg font-semibold text-sm transition-all ${
                      index === currentQuestion
                        ? "bg-brand-600 text-white ring-2 ring-brand-400"
                        : isAnswerProvided(answers[q._id])
                          ? "bg-success-100 text-success-800 hover:bg-success-200"
                          : "bg-secondary-100 text-secondary-600 hover:bg-secondary-200"
                    }`}
                  >
                    {index + 1}
                  </button>
                ))}
              </div>
              <div className="mt-4 space-y-2 text-xs">
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-success-100 rounded mr-2"></div>
                  <span className="text-secondary-600">Answered</span>
                </div>
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-secondary-100 rounded mr-2"></div>
                  <span className="text-secondary-600">Not Answered</span>
                </div>
                <div className="flex items-center">
                  <div className="w-4 h-4 bg-brand-600 rounded mr-2"></div>
                  <span className="text-secondary-600">Current</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default QuizAttempt;
