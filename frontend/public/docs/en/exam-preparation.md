# Preparing an Exam

Once the roster is ready, create a draft exam, choose the time window and prepare the questions and scoring. Publish the exam after your teaching team reviews it.

## Selecting Exam Type

Check the classroom name, for example `Operating Systems 2026`. To switch sections, select the course name at the top of the sidebar and choose the correct section. On a phone, open the menu first.

1. Open **Exams** in the classroom menu, then select **Create exam** on the Exams page.
2. Under **Exam type**, select **Written exam** and choose **Next**. For automatically judged code submissions, choose **Coding contest** instead. You can’t change the type after creating the exam.
3. Review **Timing**, select **Next** and enter `Midterm Exam 1` under **Exam details**.
4. Select **Create** to save the draft and open the exam workspace. Students cannot start a draft.

Select the arrow next to a phase in the exam sidebar to show its pages along the vertical line. Your current page stays open. Select the phase name to open its overview, or select a page to go there directly. When you collapse the sidebar, a rounded background groups the current phase with all its pages. Select the larger icon at the top to open the phase overview or a smaller icon below it to switch pages.

To return to the classroom, select **Back to classroom** at the top of the sidebar. On a phone, open the menu and select the course name at the top.

## Setting Exam Policies

Before publishing, verify the scheduled times and review the settings for your class.

- **Exam Mode**: Recommended for formal evaluations requiring pre-exam system checks, proctoring feeds, and incident logging. Can be left disabled for casual practice quizzes.
- **Allow Rejoining**: Allows students to re-enter if they accidentally close or leave the exam tab. Useful in unstable network environments, provided clear rejoin policies are communicated.
- **Attendance** requires check-in before answering. With student self check-in, use the QR Code icon to show or hide the code alongside the exam title and countdown. Students can review the rules on their own exam page. All projections for one exam share a QR code and a six-digit code that change every five minutes. Students use the same code to check out after submission. Once verified, they have ten minutes to confirm and upload their photos.
- With **Proctor confirmation**, students need no phone or photo. Select a student from the roster or seating chart, or scan the exam card on their computer. Verify their identity and confirm check-in or check-out. The scanner returns to the camera automatically. Proctors can also use these options during self check-in.

## Adding Questions

Select **Exam Management** from the left navigation. The question source panel lists available question types and lets you import existing questions from question banks.

| Question Type | Best For | Grading Method |
| --- | --- | --- |
| Multiple Choice, Single Choice, True/False | Concept checks with unambiguous answers | Automatically graded based on preset answers |
| Short Answer | Keywords, terminology, or short phrases | Instructor checks answer text |
| Essay | Derivations, architecture explanations, or reasoning | Graded by instructors according to rubrics |

In this example, we prepare two questions:

1. A 5-point multiple-choice question testing process context switching, complete with correct answer and solution explanation.
2. A 15-point essay question asking students to explain virtual memory and page faults, with points broken down per concept in the "Rubric / Reference Answer" field.

![Essay question rubric and score breakdown](/docs/images/admin-getting-started/exam-question-editor.png)

*Figure: Open-ended questions require clear grading criteria. Defining point allocations in the rubric ensures consistent grading across TAs and provides reliable grounding for optional AI-assisted grading.*

The editor saves changes automatically. Before leaving, confirm that the header indicates "All changes saved" and that the left question list displays correct types and points (totalling 20 points in this example).

> **Important**: Once students begin submitting answers, questions are locked to prevent content edits that could compromise fairness. Finalize all questions and answers before publishing; if errors are discovered after launch, log the incident and decide on a uniform adjustment strategy with your teaching team.

## Optional AI Assistance

If an AI provider is configured on your instance, instructors can open the AI Assistant in the bottom-right corner to help draft questions, distractors, or grading rubrics. AI suggestions do not automatically publish into exams: instructors remain responsible for reviewing content, answers, points, and phrasing before saving.

If AI is not configured, all steps can be completed manually without requiring public HTTPS or MCP setup. To connect external AI tools via Remote MCP in the future, follow [Ingress & Optional Features](#/docs/deployment-options) for HTTPS and authorization setup.

## Scheduling and Publishing After Review

Do not publish immediately after creating questions. Configure start/end times, exam instructions, and necessary access controls in **Settings**, then proceed to the next guide to perform a full preview. The draft state gives your team room to review and prevents students from seeing unfinished questions prematurely.

[Previous: Managing Student Rosters](#/docs/classroom-roster) · [Next: Reviewing Exam Content](#/docs/exam-review)
