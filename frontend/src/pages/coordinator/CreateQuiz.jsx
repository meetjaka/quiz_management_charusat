import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  FiPlus,
  FiTrash2,
  FiSave,
  FiArrowLeft,
  FiArrowRight,
  FiUpload,
  FiEdit3,
  FiFileText,
  FiUsers,
  FiSearch,
  FiCheck,
} from "react-icons/fi";
import { Sparkles, FileJson, Upload, Users } from "lucide-react";
import { showToast } from "../../utils/toast";
import ConfirmDialog from "../../components/ConfirmDialog";
import apiClient from "../../api";

const CreateQuizWizard = () => {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [questionInputMethod, setQuestionInputMethod] = useState("");

  // Student assignment states
  const [students, setStudents] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selectedStudents, setSelectedStudents] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState("all");
  const [studentSearch, setStudentSearch] = useState("");
  const [loadingStudents, setLoadingStudents] = useState(false);

  const [quizData, setQuizData] = useState({
    title: "",
    description: "",
    totalMarks: 0,
    passingMarks: 0,
    durationMinutes: 60,
    startTime: "",
    endTime: "",
    shuffleQuestions: false,
    shuffleOptions: false,
    maxAttempts: 1,
  });

  const [questions, setQuestions] = useState([
    {
      questionText: "",
      questionType: "mcq",
      marks: 1,
      options: ["", "", "", ""],
      correctAnswer: 0,
    },
  ]);

  // Excel upload states
  const [excelFile, setExcelFile] = useState(null);
  const [excelUploading, setExcelUploading] = useState(false);

  // JSON input states
  const [jsonInput, setJsonInput] = useState("");
  const [parsedJsonData, setParsedJsonData] = useState(null);

  const [showCancelDialog, setShowCancelDialog] = useState(false);

  // Fetch students when moving to step 4
  useEffect(() => {
    if (currentStep === 4) {
      fetchStudents();
    }
  }, [currentStep]);

  const fetchStudents = async () => {
    try {
      setLoadingStudents(true);
      const [studentsResponse, groupsResponse] = await Promise.all([
        apiClient.get("/coordinator/students", { params: { limit: 500 } }),
        apiClient.get("/groups", { params: { limit: 1000 } }),
      ]);
      setStudents(studentsResponse.data.data || []);
      setGroups(groupsResponse.data.data || []);
    } catch (err) {
      showToast.error(err.response?.data?.message || "Failed to fetch students and groups");
      console.error("Error fetching students and groups:", err);
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleStudentSelect = (studentId) => {
    setSelectedStudents((prev) => {
      if (prev.includes(studentId)) {
        return prev.filter((id) => id !== studentId);
      } else {
        return [...prev, studentId];
      }
    });
  };

  const handleSelectAll = () => {
    const filteredStudents = getFilteredStudents();
    const allFilteredStudentsSelected =
      filteredStudents.length > 0 &&
      filteredStudents.every((student) => selectedStudents.includes(student._id));

    if (allFilteredStudentsSelected) {
      setSelectedStudents((prev) =>
        prev.filter((id) => !filteredStudents.some((student) => student._id === id)),
      );
    } else {
      const newSelected = [
        ...new Set([
          ...selectedStudents,
          ...filteredStudents.map((student) => student._id),
        ]),
      ];
      setSelectedStudents(newSelected);
    }
  };

  const getFilteredStudents = () => {
    const search = studentSearch.trim().toLowerCase();
    const selectedGroup = groups.find((group) => group._id === selectedGroupId);

    return students.filter((student) => {
      const isInSelectedGroup =
        !selectedGroup ||
        (selectedGroup.members || []).some((member) => {
          const memberId = member.user?._id || member.user;
          return String(memberId) === student._id;
        });
      const matchesSearch =
        !search ||
        student.fullName?.toLowerCase().includes(search) ||
        student.email?.toLowerCase().includes(search) ||
        student.studentId?.toLowerCase().includes(search) ||
        student.enrollmentNumber?.toLowerCase().includes(search) ||
        student.department?.toLowerCase().includes(search);

      return isInSelectedGroup && matchesSearch;
    });
  };

  const handleQuizDataChange = (field, value) => {
    setQuizData((prev) => ({ ...prev, [field]: value }));
  };

  const handleQuestionChange = (index, field, value) => {
    const newQuestions = [...questions];
    newQuestions[index][field] = value;
    setQuestions(newQuestions);
  };

  const handleOptionChange = (questionIndex, optionIndex, value) => {
    const newQuestions = [...questions];
    newQuestions[questionIndex].options[optionIndex] = value;
    setQuestions(newQuestions);
  };

  const addQuestion = () => {
    setQuestions([
      ...questions,
      {
        questionText: "",
        questionType: "mcq",
        marks: 1,
        options: ["", "", "", ""],
        correctAnswer: 0,
      },
    ]);
  };

  const removeQuestion = (index) => {
    if (questions.length > 1) {
      setQuestions(questions.filter((_, i) => i !== index));
    } else {
      showToast.error("At least one question is required");
    }
  };

  const validateStep1 = () => {
    if (!quizData.title.trim()) {
      showToast.error("Quiz title is required");
      return false;
    }
    if (!quizData.description.trim()) {
      showToast.error("Quiz description is required");
      return false;
    }
    if (quizData.totalMarks <= 0) {
      showToast.error("Total marks must be greater than 0");
      return false;
    }
    if (
      quizData.passingMarks < 0 ||
      quizData.passingMarks > quizData.totalMarks
    ) {
      showToast.error("Passing marks must be between 0 and total marks");
      return false;
    }
    if (quizData.durationMinutes <= 0) {
      showToast.error("Duration must be greater than 0");
      return false;
    }
    if (!quizData.startTime || !quizData.endTime) {
      showToast.error("Start and end times are required");
      return false;
    }
    if (new Date(quizData.startTime) >= new Date(quizData.endTime)) {
      showToast.error("End time must be after start time");
      return false;
    }
    return true;
  };

  const validateStep2 = () => {
    if (!questionInputMethod) {
      showToast.error("Please select a question input method");
      return false;
    }
    return true;
  };

  const validateStep3 = () => {
    if (questionInputMethod === "manual") {
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        if (!q.questionText.trim()) {
          showToast.error(`Question ${i + 1}: Question text is required`);
          return false;
        }
        if (q.marks <= 0) {
          showToast.error(`Question ${i + 1}: Marks must be greater than 0`);
          return false;
        }
        if (q.questionType === "mcq") {
          const emptyOptions = q.options.filter((opt) => !opt.trim()).length;
          if (emptyOptions > 0) {
            showToast.error(`Question ${i + 1}: All options must be filled`);
            return false;
          }
        }
      }

      const totalQuestionMarks = questions.reduce(
        (sum, q) => sum + parseFloat(q.marks),
        0,
      );
      if (totalQuestionMarks !== quizData.totalMarks) {
        showToast.error(
          `Total question marks (${totalQuestionMarks}) must equal quiz total marks (${quizData.totalMarks})`,
        );
        return false;
      }
    } else if (questionInputMethod === "json") {
      if (!parsedJsonData) {
        showToast.error("Please parse the JSON first");
        return false;
      }
    } else if (questionInputMethod === "excel") {
      if (!excelFile) {
        showToast.error("Please upload an Excel file");
        return false;
      }
    }

    return true;
  };

  const validateStep4 = () => {
    if (selectedStudents.length === 0) {
      showToast.error("Please select at least one student to assign the quiz");
      return false;
    }
    return true;
  };

  // Excel file handling
  const handleExcelFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const allowedTypes = [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-excel",
      ];
      if (!allowedTypes.includes(file.type)) {
        showToast.error("Please upload a valid Excel file (.xlsx or .xls)");
        return;
      }
      setExcelFile(file);
    }
  };

  // JSON parsing
  const handleParseJson = () => {
    try {
      let cleanedInput = jsonInput.trim();
      if (cleanedInput.startsWith("```")) {
        cleanedInput = cleanedInput
          .replace(/```json\n?/g, "")
          .replace(/```\n?/g, "")
          .trim();
      }

      const parsed = JSON.parse(cleanedInput);
      if (!parsed.questions || !Array.isArray(parsed.questions)) {
        throw new Error('Invalid format: "questions" array is required');
      }
      if (parsed.questions.length === 0) {
        throw new Error("No questions found in the JSON");
      }

      setParsedJsonData(parsed);
      showToast.success(
        `Successfully parsed ${parsed.questions.length} questions!`,
      );
    } catch (err) {
      setParsedJsonData(null);
      showToast.error("Failed to parse JSON: " + err.message);
    }
  };

  const handleNext = () => {
    if (currentStep === 1) {
      if (validateStep1()) {
        setCurrentStep(2);
      }
    } else if (currentStep === 2) {
      if (validateStep2()) {
        setCurrentStep(3);
      }
    } else if (currentStep === 3) {
      if (validateStep3()) {
        setCurrentStep(4);
      }
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSubmit = async () => {
    if (!validateStep4()) return;

    try {
      setLoading(true);
      let quizId = null;

      if (questionInputMethod === "excel" && excelFile) {
        // Handle Excel upload
        const formData = new FormData();
        formData.append("file", excelFile);
        formData.append("title", quizData.title);
        formData.append("description", quizData.description);
        formData.append("startTime", quizData.startTime);
        formData.append("endTime", quizData.endTime);
        formData.append("duration", quizData.durationMinutes.toString());
        formData.append("passingMarks", quizData.passingMarks.toString());
        formData.append("maxAttempts", quizData.maxAttempts.toString());
        formData.append(
          "shuffleQuestions",
          quizData.shuffleQuestions.toString(),
        );
        formData.append("shuffleOptions", quizData.shuffleOptions.toString());
        formData.append("status", "published");

        const response = await apiClient.post(
          "/coordinator/quizzes/upload-excel",
          formData,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
          },
        );

        quizId = response.data.data?._id || response.data.quiz?._id;
      } else if (questionInputMethod === "json" && parsedJsonData) {
        // Handle JSON creation
        const quizResponse = await apiClient.post("/coordinator/quizzes", {
          ...quizData,
          status: "published",
          isActive: true,
        });
        quizId = quizResponse.data.data._id;

        // Add questions from parsed JSON
        const questionsToAdd = parsedJsonData.questions.map((q, idx) => {
          const questionData = {
            questionText: q.questionText,
            questionType: q.questionType,
            marks: q.marks || 1,
            orderNumber: idx + 1,
          };

          if (q.questionType === "short_answer") {
            questionData.correctAnswer = q.correctAnswer || "";
          } else {
            questionData.options = q.options.map((opt) => ({
              text: opt.text,
              isCorrect: opt.isCorrect || false,
            }));
          }

          return questionData;
        });

        await apiClient.post(`/coordinator/quizzes/${quizId}/questions/bulk`, {
          questions: questionsToAdd,
        });
      } else {
        // Handle manual question creation
        const quizResponse = await apiClient.post("/coordinator/quizzes", {
          ...quizData,
          status: "published",
          isActive: true,
        });
        quizId = quizResponse.data.data._id;

        // Add questions
        for (const question of questions) {
          // Convert options format for MCQ questions
          let questionData = {
            questionText: question.questionText,
            questionType: question.questionType,
            marks: question.marks,
            orderNumber: questions.indexOf(question) + 1,
          };

          if (
            question.questionType === "mcq" ||
            question.questionType === "true_false"
          ) {
            // Convert options array of strings to array of objects
            questionData.options = (question.options || []).map((opt, idx) => ({
              text: opt,
              isCorrect: idx === question.correctAnswer,
            }));
          } else if (question.questionType === "short_answer") {
            // For short answer, use the option at correctAnswer index as the answer
            questionData.correctAnswer =
              question.options[question.correctAnswer] ||
              question.correctAnswer ||
              "";
          }

          await apiClient.post(
            `/coordinator/quizzes/${quizId}/questions`,
            questionData,
          );
        }
      }

      // Assign selected students to the quiz
      if (quizId && selectedStudents.length > 0) {
        await apiClient.post(`/coordinator/quizzes/${quizId}/assign`, {
          studentIds: selectedStudents,
        });
      }

      showToast.success(
        `Quiz created and assigned to ${selectedStudents.length} student(s)!`,
      );
      navigate("/coordinator/quizzes");
    } catch (err) {
      const errorMsg = err.response?.data?.message || "Failed to create quiz";
      showToast.error(errorMsg);
      console.error("Error creating quiz:", err);
    } finally {
      setLoading(false);
    }
  };

  const filteredStudents = getFilteredStudents();
  const allFilteredStudentsSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((student) => selectedStudents.includes(student._id));

  return (
    <div className="min-h-screen bg-secondary-50 py-8">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Progress Bar */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            <span
              className={`text-sm font-medium ${currentStep >= 1 ? "text-brand-600" : "text-secondary-400"}`}
            >
              Quiz Details
            </span>
            <span
              className={`text-sm font-medium ${currentStep >= 2 ? "text-brand-600" : "text-secondary-400"}`}
            >
              Question Method
            </span>
            <span
              className={`text-sm font-medium ${currentStep >= 3 ? "text-brand-600" : "text-secondary-400"}`}
            >
              Add Questions
            </span>
            <span
              className={`text-sm font-medium ${currentStep >= 4 ? "text-brand-600" : "text-secondary-400"}`}
            >
              Assign Students
            </span>
          </div>
          <div className="h-2 bg-secondary-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-600 transition-all duration-300"
              style={{ width: `${(currentStep / 4) * 100}%` }}
            />
          </div>
        </div>

        {/* Step 1: Quiz Details */}
        {currentStep === 1 && (
          <div className="bg-white rounded-lg shadow-card-hover p-6">
            <h2 className="text-2xl font-bold text-secondary-900 mb-6">
              Quiz Details
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-secondary-700 mb-2">
                  Quiz Title *
                </label>
                <input
                  type="text"
                  value={quizData.title}
                  onChange={(e) =>
                    handleQuizDataChange("title", e.target.value)
                  }
                  className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  placeholder="Enter quiz title"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-secondary-700 mb-2">
                  Quiz Description *
                </label>
                <textarea
                  value={quizData.description}
                  onChange={(e) =>
                    handleQuizDataChange("description", e.target.value)
                  }
                  className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  rows="3"
                  placeholder="Enter quiz description"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-secondary-700 mb-2">
                    Total Marks *
                  </label>
                  <input
                    type="number"
                    value={quizData.totalMarks}
                    onChange={(e) =>
                      handleQuizDataChange(
                        "totalMarks",
                        parseFloat(e.target.value),
                      )
                    }
                    className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                    min="1"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-secondary-700 mb-2">
                    Passing Marks *
                  </label>
                  <input
                    type="number"
                    value={quizData.passingMarks}
                    onChange={(e) =>
                      handleQuizDataChange(
                        "passingMarks",
                        parseFloat(e.target.value),
                      )
                    }
                    className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                    min="0"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-secondary-700 mb-2">
                    Duration (minutes) *
                  </label>
                  <input
                    type="number"
                    value={quizData.durationMinutes}
                    onChange={(e) =>
                      handleQuizDataChange(
                        "durationMinutes",
                        parseInt(e.target.value),
                      )
                    }
                    className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                    min="1"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-secondary-700 mb-2">
                    Max Attempts *
                  </label>
                  <input
                    type="number"
                    value={quizData.maxAttempts}
                    onChange={(e) =>
                      handleQuizDataChange(
                        "maxAttempts",
                        parseInt(e.target.value),
                      )
                    }
                    className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                    min="1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-secondary-700 mb-2">
                    Start Time *
                  </label>
                  <input
                    type="datetime-local"
                    value={quizData.startTime}
                    onChange={(e) =>
                      handleQuizDataChange("startTime", e.target.value)
                    }
                    className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-secondary-700 mb-2">
                    End Time *
                  </label>
                  <input
                    type="datetime-local"
                    value={quizData.endTime}
                    onChange={(e) =>
                      handleQuizDataChange("endTime", e.target.value)
                    }
                    className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={quizData.shuffleQuestions}
                    onChange={(e) =>
                      handleQuizDataChange("shuffleQuestions", e.target.checked)
                    }
                    className="h-4 w-4 text-brand-600 focus:ring-brand-500 border-secondary-300 rounded"
                  />
                  <span className="ml-2 text-sm text-secondary-700">
                    Shuffle questions for each student
                  </span>
                </label>

                <label className="flex items-center">
                  <input
                    type="checkbox"
                    checked={quizData.shuffleOptions}
                    onChange={(e) =>
                      handleQuizDataChange("shuffleOptions", e.target.checked)
                    }
                    className="h-4 w-4 text-brand-600 focus:ring-brand-500 border-secondary-300 rounded"
                  />
                  <span className="ml-2 text-sm text-secondary-700">
                    Shuffle answer options
                  </span>
                </label>
              </div>
            </div>

            <div className="mt-6 flex justify-between">
              <button
                onClick={() => setShowCancelDialog(true)}
                className="px-6 py-2 border border-secondary-300 text-secondary-700 rounded-lg hover:bg-secondary-50 transition-colors"
              >
                <FiArrowLeft className="inline mr-2" />
                Cancel
              </button>
              <button
                onClick={handleNext}
                className="px-6 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-colors"
              >
                Next: Choose Question Method
                <FiArrowRight className="inline ml-2" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Choose Question Input Method */}
        {currentStep === 2 && (
          <div className="bg-white rounded-lg shadow-card-hover p-6">
            <h2 className="text-2xl font-bold text-secondary-900 mb-6">
              Choose Question Input Method
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Manual Entry Option */}
              <div
                className={`border-2 rounded-lg p-6 cursor-pointer transition-all ${
                  questionInputMethod === "manual"
                    ? "border-brand-500 bg-brand-50"
                    : "border-secondary-200 hover:border-brand-300"
                }`}
                onClick={() => setQuestionInputMethod("manual")}
              >
                <div className="text-center">
                  <FiEdit3 className="mx-auto text-4xl text-brand-600 mb-4" />
                  <h3 className="text-lg font-semibold text-secondary-900 mb-2">
                    Manual Entry
                  </h3>
                  <p className="text-sm text-secondary-600 mb-4">
                    Create questions one by one using the form interface
                  </p>
                  <div className="text-xs text-secondary-500">
                    <div>✓ Full control over questions</div>
                    <div>✓ Rich editing interface</div>
                    <div>✓ Multiple question types</div>
                  </div>
                </div>
              </div>

              {/* ChatGPT/JSON Option */}
              <div
                className={`border-2 rounded-lg p-6 cursor-pointer transition-all ${
                  questionInputMethod === "json"
                    ? "border-brand-500 bg-brand-50"
                    : "border-secondary-200 hover:border-brand-300"
                }`}
                onClick={() => setQuestionInputMethod("json")}
              >
                <div className="text-center">
                  <Sparkles className="mx-auto text-4xl text-success-600 mb-4" />
                  <h3 className="text-lg font-semibold text-secondary-900 mb-2">
                    ChatGPT JSON
                  </h3>
                  <p className="text-sm text-secondary-600 mb-4">
                    Generate questions using AI and paste JSON format
                  </p>
                  <div className="text-xs text-secondary-500">
                    <div>✓ AI-powered generation</div>
                    <div>✓ Quick bulk creation</div>
                    <div>✓ Smart question variety</div>
                  </div>
                </div>
              </div>

              {/* Excel Upload Option */}
              <div
                className={`border-2 rounded-lg p-6 cursor-pointer transition-all ${
                  questionInputMethod === "excel"
                    ? "border-brand-500 bg-brand-50"
                    : "border-secondary-200 hover:border-brand-300"
                }`}
                onClick={() => setQuestionInputMethod("excel")}
              >
                <div className="text-center">
                  <Upload className="mx-auto text-4xl text-warning-600 mb-4" />
                  <h3 className="text-lg font-semibold text-secondary-900 mb-2">
                    Excel Upload
                  </h3>
                  <p className="text-sm text-secondary-600 mb-4">
                    Upload questions from a formatted Excel file
                  </p>
                  <div className="text-xs text-secondary-500">
                    <div>✓ Bulk import from Excel</div>
                    <div>✓ Structured data format</div>
                    <div>✓ Easy to prepare offline</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 flex justify-between">
              <button
                onClick={handleBack}
                className="px-6 py-2 border border-secondary-300 text-secondary-700 rounded-lg hover:bg-secondary-50 transition-colors"
              >
                <FiArrowLeft className="inline mr-2" />
                Back
              </button>
              <button
                onClick={handleNext}
                disabled={!questionInputMethod}
                className="px-6 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next: Add Questions
                <FiArrowRight className="inline ml-2" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Add Questions */}
        {currentStep === 3 && (
          <div className="space-y-4">
            {/* Manual Questions */}
            {questionInputMethod === "manual" && (
              <div className="bg-white rounded-lg shadow-card-hover p-6">
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-2xl font-bold text-secondary-900">
                    Add Questions Manually
                  </h2>
                  <div className="text-sm text-secondary-600">
                    Total:{" "}
                    {questions.reduce(
                      (sum, q) => sum + parseFloat(q.marks || 0),
                      0,
                    )}{" "}
                    / {quizData.totalMarks} marks
                  </div>
                </div>

                {questions.map((question, qIndex) => (
                  <div
                    key={qIndex}
                    className="mb-6 pb-6 border-b border-secondary-200 last:border-0"
                  >
                    <div className="flex justify-between items-start mb-4">
                      <h3 className="text-lg font-semibold text-secondary-800">
                        Question {qIndex + 1}
                      </h3>
                      {questions.length > 1 && (
                        <button
                          onClick={() => removeQuestion(qIndex)}
                          className="text-danger-600 hover:text-danger-800 transition-colors"
                        >
                          <FiTrash2 className="text-xl" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-secondary-700 mb-2">
                          Question Text *
                        </label>
                        <textarea
                          value={question.questionText}
                          onChange={(e) =>
                            handleQuestionChange(
                              qIndex,
                              "questionText",
                              e.target.value,
                            )
                          }
                          className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                          rows="3"
                          placeholder="Enter question text"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-sm font-medium text-secondary-700 mb-2">
                            Question Type
                          </label>
                          <select
                            value={question.questionType}
                            onChange={(e) =>
                              handleQuestionChange(
                                qIndex,
                                "questionType",
                                e.target.value,
                              )
                            }
                            className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                          >
                            <option value="mcq">Multiple Choice</option>
                            <option value="true_false">True/False</option>
                            <option value="short_answer">Short Answer</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-sm font-medium text-secondary-700 mb-2">
                            Marks *
                          </label>
                          <input
                            type="number"
                            value={question.marks}
                            onChange={(e) =>
                              handleQuestionChange(
                                qIndex,
                                "marks",
                                parseFloat(e.target.value),
                              )
                            }
                            className="w-full px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                            min="0.5"
                            step="0.5"
                          />
                        </div>
                      </div>

                      {question.questionType === "mcq" && (
                        <div>
                          <label className="block text-sm font-medium text-secondary-700 mb-2">
                            Answer Options *
                          </label>
                          <div className="space-y-2">
                            {question.options.map((option, optIndex) => (
                              <div
                                key={optIndex}
                                className="flex items-center space-x-3"
                              >
                                <input
                                  type="radio"
                                  name={`correct-${qIndex}`}
                                  checked={question.correctAnswer === optIndex}
                                  onChange={() =>
                                    handleQuestionChange(
                                      qIndex,
                                      "correctAnswer",
                                      optIndex,
                                    )
                                  }
                                  className="h-4 w-4 text-brand-600 focus:ring-brand-500"
                                />
                                <input
                                  type="text"
                                  value={option}
                                  onChange={(e) =>
                                    handleOptionChange(
                                      qIndex,
                                      optIndex,
                                      e.target.value,
                                    )
                                  }
                                  className="flex-1 px-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                                  placeholder={`Option ${String.fromCharCode(65 + optIndex)}`}
                                />
                              </div>
                            ))}
                          </div>
                          <p className="text-xs text-secondary-500 mt-2">
                            Select the correct answer
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                <button
                  onClick={addQuestion}
                  className="w-full py-3 border-2 border-dashed border-secondary-300 text-secondary-600 rounded-lg hover:border-brand-500 hover:text-brand-600 transition-colors"
                >
                  <FiPlus className="inline mr-2" />
                  Add Another Question
                </button>
              </div>
            )}

            {/* JSON Input */}
            {questionInputMethod === "json" && (
              <div className="bg-white rounded-lg shadow-card-hover p-6">
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-2xl font-bold text-secondary-900">
                    Paste JSON from ChatGPT
                  </h2>
                  <a
                    href="/coordinator/quiz-format-guide"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 bg-brand-600 text-white px-4 py-2 rounded-lg hover:bg-brand-700 transition-colors text-sm"
                  >
                    <FileJson className="w-4 h-4" />
                    View Guide
                  </a>
                </div>

                <div className="mb-4">
                  <textarea
                    value={jsonInput}
                    onChange={(e) => setJsonInput(e.target.value)}
                    placeholder="Paste the JSON code here... Should start with { and end with }"
                    className="w-full h-64 px-3 py-2 border border-secondary-300 rounded-lg font-mono text-sm focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
                  />
                </div>

                <button
                  onClick={handleParseJson}
                  disabled={!jsonInput.trim()}
                  className="mb-4 w-full flex items-center justify-center gap-2 bg-success-600 text-white py-3 rounded-lg hover:bg-success-700 disabled:bg-secondary-400 disabled:cursor-not-allowed font-medium transition-colors"
                >
                  <FiFileText className="w-5 h-5" />
                  Parse & Preview Questions
                </button>

                {parsedJsonData && (
                  <div className="bg-secondary-50 rounded-lg p-4">
                    <h3 className="font-semibold text-secondary-900 mb-2">
                      ✅ Successfully parsed {parsedJsonData.questions.length}{" "}
                      questions
                    </h3>
                    <div className="text-sm text-secondary-600">
                      Total marks:{" "}
                      {parsedJsonData.questions.reduce(
                        (sum, q) => sum + (q.marks || 1),
                        0,
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Excel Upload */}
            {questionInputMethod === "excel" && (
              <div className="bg-white rounded-lg shadow-card-hover p-6">
                <h2 className="text-2xl font-bold text-secondary-900 mb-6">
                  Upload Excel File
                </h2>

                <div className="mb-6">
                  <label className="block text-sm font-medium text-secondary-700 mb-2">
                    Select Excel File *
                  </label>
                  <div className="flex items-center space-x-4">
                    <input
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleExcelFileChange}
                      className="hidden"
                      id="excel-upload"
                    />
                    <label
                      htmlFor="excel-upload"
                      className="flex items-center gap-2 bg-brand-600 text-white px-6 py-3 rounded-lg hover:bg-brand-700 transition-colors cursor-pointer"
                    >
                      <FiUpload className="w-4 h-4" />
                      Choose Excel File
                    </label>
                    {excelFile && (
                      <span className="text-sm text-secondary-600">
                        Selected: {excelFile.name}
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-brand-50 rounded-lg p-4 mb-4">
                  <h3 className="font-semibold text-brand-900 mb-2">
                    Excel Format Requirements:
                  </h3>
                  <div className="text-sm text-brand-800 space-y-1">
                    <div>• Column A: Question Text</div>
                    <div>• Column B: Option A</div>
                    <div>• Column C: Option B</div>
                    <div>• Column D: Option C</div>
                    <div>• Column E: Option D</div>
                    <div>• Column F: Correct Answer (A, B, C, or D)</div>
                    <div>• Column G: Marks (numeric)</div>
                  </div>
                </div>

                {excelFile && (
                  <div className="bg-success-50 rounded-lg p-4">
                    <h3 className="font-semibold text-success-900 mb-2">
                      ✅ File ready for upload: {excelFile.name}
                    </h3>
                    <div className="text-sm text-success-800">
                      Questions will be imported when you create the quiz.
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Navigation Buttons */}
            <div className="flex justify-between">
              <button
                onClick={handleBack}
                className="px-6 py-2 border border-secondary-300 text-secondary-700 rounded-lg hover:bg-secondary-50 transition-colors"
              >
                <FiArrowLeft className="inline mr-2" />
                Back
              </button>
              <button
                onClick={handleNext}
                className="px-6 py-2 bg-brand-600 text-white rounded-lg hover:bg-brand-700 transition-colors"
              >
                Next: Assign Students
                <FiArrowRight className="inline ml-2" />
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Assign Students */}
        {currentStep === 4 && (
          <div className="bg-white rounded-lg shadow-card-hover p-6">
            <div className="flex justify-between items-center mb-6">
              <div>
                <h2 className="text-2xl font-bold text-secondary-900">
                  Assign Students
                </h2>
                <p className="text-secondary-600 mt-1">
                  Select students who can take this quiz
                </p>
              </div>
              <div className="text-sm text-secondary-600 bg-brand-50 px-4 py-2 rounded-lg">
                <FiUsers className="inline mr-2" />
                {selectedStudents.length} student(s) selected
              </div>
            </div>

            {/* Search and Select All */}
            <div className="flex flex-col sm:flex-row gap-4 mb-6">
              <div className="flex-1 relative">
                <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-secondary-400" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search students by name, email, ID, or department..."
                  className="w-full pl-10 pr-4 py-2 border border-secondary-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-transparent"
                />
              </div>
              <select
                aria-label="Filter students by group"
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
                className="px-3 py-2 border border-secondary-300 rounded-lg bg-white focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              >
                <option value="all">All groups</option>
                {groups.map((group) => (
                  <option key={group._id} value={group._id}>
                    {group.name}
                  </option>
                ))}
              </select>
              <button
                onClick={handleSelectAll}
                className="px-4 py-2 border border-secondary-300 rounded-lg hover:bg-secondary-50 transition-colors flex items-center gap-2"
              >
                <FiCheck
                  className={
                    allFilteredStudentsSelected
                      ? "text-success-600"
                      : "text-secondary-400"
                  }
                />
                {allFilteredStudentsSelected ? "Deselect All" : "Select All"}
              </button>
            </div>

            {/* Students List */}
            {loadingStudents ? (
              <div className="flex items-center justify-center py-12">
                <div className="text-center">
                  <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600"></div>
                  <p className="mt-4 text-secondary-600">Loading students...</p>
                </div>
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="text-center py-12 bg-secondary-50 rounded-lg">
                <Users className="w-12 h-12 text-secondary-300 mx-auto mb-4" />
                <p className="text-secondary-600">
                  {selectedGroupId !== "all"
                    ? "No students found in this group"
                    : studentSearch
                      ? "No students match your search"
                      : "No students available"}
                </p>
              </div>
            ) : (
              <div className="border border-secondary-200 rounded-lg overflow-hidden max-h-96 overflow-y-auto">
                <table className="min-w-full divide-y divide-secondary-200">
                  <thead className="bg-secondary-50 sticky top-0">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-secondary-500 uppercase tracking-wider w-12">
                        Select
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-secondary-500 uppercase tracking-wider">
                        Student Name
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-secondary-500 uppercase tracking-wider">
                        Email
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-secondary-500 uppercase tracking-wider">
                        Student ID
                      </th>
                      <th className="px-4 py-3 text-left text-xs font-semibold text-secondary-500 uppercase tracking-wider">
                        Department
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-secondary-200">
                    {filteredStudents.map((student) => (
                      <tr
                        key={student._id}
                        onClick={() => handleStudentSelect(student._id)}
                        className={`cursor-pointer hover:bg-secondary-50 transition-colors ${
                          selectedStudents.includes(student._id)
                            ? "bg-brand-50"
                            : ""
                        }`}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedStudents.includes(student._id)}
                            onChange={() => handleStudentSelect(student._id)}
                            className="h-4 w-4 text-brand-600 focus:ring-brand-500 border-secondary-300 rounded"
                            onClick={(e) => e.stopPropagation()}
                          />
                        </td>
                        <td className="px-4 py-3 text-sm font-medium text-secondary-900">
                          {student.fullName}
                        </td>
                        <td className="px-4 py-3 text-sm text-secondary-600">
                          {student.email}
                        </td>
                        <td className="px-4 py-3 text-sm text-secondary-600">
                          {student.enrollmentNumber || student.studentId || "-"}
                        </td>
                        <td className="px-4 py-3 text-sm text-secondary-600">
                          {student.department || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Selected Students Summary */}
            {selectedStudents.length > 0 && (
              <div className="mt-4 p-4 bg-success-50 rounded-lg">
                <h4 className="font-semibold text-success-900 mb-2">
                  ✅ {selectedStudents.length} student(s) will be assigned to
                  this quiz
                </h4>
                <p className="text-sm text-success-800">
                  Selected students will receive email notifications and can
                  attempt the quiz during the scheduled time.
                </p>
              </div>
            )}

            {/* Navigation Buttons */}
            <div className="mt-6 flex justify-between">
              <button
                onClick={handleBack}
                className="px-6 py-2 border border-secondary-300 text-secondary-700 rounded-lg hover:bg-secondary-50 transition-colors"
              >
                <FiArrowLeft className="inline mr-2" />
                Back
              </button>
              <button
                onClick={handleSubmit}
                disabled={loading || selectedStudents.length === 0}
                className="px-6 py-2 bg-success-600 text-white rounded-lg hover:bg-success-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FiSave className="inline mr-2" />
                {loading ? "Creating Quiz..." : "Create Quiz & Assign Students"}
              </button>
            </div>
          </div>
        )}

        {/* Cancel Confirmation Dialog */}
        <ConfirmDialog
          isOpen={showCancelDialog}
          onClose={() => setShowCancelDialog(false)}
          onConfirm={() => navigate("/coordinator/quizzes")}
          title="Cancel Quiz Creation?"
          message="All your progress will be lost. Are you sure you want to cancel?"
          confirmText="Yes, Cancel"
          cancelText="Continue Editing"
          type="danger"
        />
      </div>
    </div>
  );
};

export default CreateQuizWizard;
