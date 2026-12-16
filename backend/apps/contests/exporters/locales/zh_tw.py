"""
Traditional Chinese (zh-TW) labels for contest exporters.
"""

LABELS = {
    'question_group': '題組',
    # Score related
    'score': '分數',
    'total_score': '總分',
    'solved': '解題數',
    'rank': '排名',
    'submissions': '提交次數',
    'ac_rate': 'AC 率',
    'final_rank': '最終排名',
    'current_rank': '當前排名',

    # Problem related
    'description': '題目描述',
    'input_description': '輸入說明',
    'output_description': '輸出說明',
    'hint': '提示',
    'sample_cases': '範例測試',
    'example': '範例',
    'input': '輸入',
    'output': '輸出',
    'empty': '(空)',

    # Difficulty
    'difficulty': '難度',
    'easy': '簡單',
    'medium': '中等',
    'hard': '困難',

    # Status
    'ac': 'AC',
    'wa': 'WA',
    'tle': 'TLE',
    'mle': 'MLE',
    're': 'RE',
    'ce': 'CE',
    'pending': '評測中',
    'judging': '評測中',
    'not_attempted': '未作答',
    'partial': '部分',

    # Contest
    'contest_rules': '競賽規則',
    'problem_structure': '題目結構',
    'exam_time': '考試時間',
    'duration': '時長',
    'time_limit': '時間限制',
    'memory_limit': '記憶體限制',
    'start_time': '開始時間',
    'end_time': '結束時間',

    # Report
    'domains': '評量領域',
    'domain_count': '題數',
    'domain_rate': '個人得分率',
    'domain_average': '班平均',
    'personal_report': '個人成績報告',
    'student': '學生',
    'generated': '報告產生時間',
    'problem_status': '題目繳交狀況',
    'difficulty_stats': '難度統計',
    'submission_timeline': '提交時間分布',
    'cumulative_solved': '累計解題數',
    'problem_details': '題目詳情',
    'accepted_code': '通過的程式碼',
    'best_submission': '最佳提交 (部分得分)',
    'last_submission': '最後提交',
    'problems_label': '題數',
    'score_label': '得分',
    'tries_label': '提交',

    # Misc
    'no_description': '_未提供描述。_',
    'no_rules': '_未提供規則。_',
    'time_format': '{hours}:{minutes:02d}',
    'problems': '題目',

    # Chart labels
    'no_submissions': '無提交記錄',
    'failed': '未通過',

    # Anti-cheat
    'qjudge_anti_cheat_title': 'QJudge 防作弊機制',
    'qjudge_anti_cheat_desc': '本次考試使用 <strong>QJudge OJ</strong> 進行，系統會偵測跳離視窗等異常行為。',
    'qjudge_anti_cheat_warning': '若被系統偵測到可疑行為，且監考助教判定<strong>並非誤觸</strong>，將會<strong>直接鎖定至考試結束</strong>，無法繼續作答！請專心作答，避免不必要的視窗切換。',

    # OJ environment
    'oj_environment': 'OJ 環境',
    'compiler': '編譯器',
    'compile_command': '編譯指令',
    'io_instruction': '輸入輸出',
    'grading': '評分',

    # Paper Exam Labels
    'candidate_name': '姓名',
    'candidate_id': '學號',
    'candidate_class': '班級',
    'exam_time': '考試時段',
    'duration': '作答限時',
    'total_questions': '題數',
    'total_score': '滿分',
    'answer_key': '答案總表',
    'no_questions': '目前尚未建立題目。',
    'points_unit': '分',
    'answer': '答案',
    'question_no': '題號',
    'score_col': '配分',
    'answer_col': '答案',
    'instructions_title': '作答說明',
    'answer_lines': '作答區',
    'choice_marking_hint': '請於答案欄勾選或圈選',
    'answer_key_note': '長答題請參考上方各題詳解。',
    'exam_paper_official': '正式考卷',
    'exam_paper_question': '題目卷',
    'exam_paper_answer': '答案卷',
    'not_set': '未設定',
    'minutes_label': '分鐘',

    # Report Labels
    'correct_rate': '正確率',
    'question_overview': '逐題總覽',
    'status_label': '狀態',
    'unanswered': '未作答',
    'correct': '正確',
    'wrong': '錯誤',
    'ta_feedback': 'TA 評語',
    'your_answer': '你的答案',
    'your_choice': '你的選擇',
    'reference_answer': '參考答案',
    'explanation': '詳解',
    'selected': '你的選擇',
    'time_axis_label': '時間 (時:分)',
    'cumulative_score': '累計分數',

    # Question types
    'true_false': '是非題',
    'single_choice': '單選題',
    'multiple_choice': '多選題',
    'short_answer': '簡答題',
    'essay': '問答題',
}
