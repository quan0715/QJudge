"""Labels scoped to coding papers. Contest names, course names and custom rules stay verbatim."""
from . import get_labels

_PAPER = {
    'zh-TW': dict(
        languages='作答語言', count='共 {n} 題', total='滿分 {n} 分', number='題號', question='題目',
        points='配分', unit='分', seconds='秒', minutes='分鐘', starts='開始', ends='結束',
        continued='題（續）', instructions='作答說明', restrictions='程式碼限制', required='必須包含',
        forbidden='禁止使用', monitoring='本場考試已啟用防作弊機制，系統會偵測離開考試視窗等異常行為。',
        io='各題獨立作答。請從標準輸入讀取資料，依題目指定的大小寫、空格和換行格式寫至標準輸出。',
    ),
    'en': dict(
        languages='Languages', count='{n} questions', single='1 question', total='{n} points', number='ID', question='Question',
        points='Points', unit='pts', seconds='s', minutes='minutes', starts='Starts', ends='Ends',
        continued='(continued)', instructions='Instructions', restrictions='Code restrictions',
        required='Required', forbidden='Forbidden',
        monitoring='Exam monitoring is enabled. Leaving the exam window and other unusual activity may be recorded.',
        io='Solve each question independently. Read from standard input and write to standard output, observing case, spaces and line breaks.',
    ),
    'ja': dict(
        languages='使用言語', count='全{n}問', total='{n}点満点', number='問題番号', question='問題名',
        points='配点', unit='点', seconds='秒', minutes='分', starts='開始', ends='終了',
        continued='（続き）', instructions='解答上の注意', restrictions='コードの制約',
        required='必須', forbidden='使用禁止', contest_rules='試験規則',
        monitoring='試験中は、試験画面からの移動などが記録されます。',
        io='各問題は独立しています。標準入力から読み取り、大文字と小文字、空白、改行の指定に従って標準出力に書き出してください。',
        input_description='入力形式', output_description='出力形式', hint='ヒント', example='例',
        input='入力', output='出力', empty='（空）', time_limit='実行時間制限', memory_limit='メモリ制限',
    ),
    'ko': dict(
        languages='사용 언어', count='총 {n}문제', total='{n}점 만점', number='번호', question='문제',
        points='배점', unit='점', seconds='초', minutes='분', starts='시작', ends='종료',
        continued='(계속)', instructions='답안 작성 안내', restrictions='코드 제한',
        required='필수', forbidden='사용 금지', contest_rules='시험 규정',
        monitoring='시험 중에는 시험 화면 이탈 등의 활동이 기록됩니다.',
        io='각 문제는 독립적입니다. 표준 입력으로 데이터를 읽고 대소문자, 공백, 줄바꿈 규칙에 맞게 표준 출력으로 답을 출력하세요.',
        input_description='입력 형식', output_description='출력 형식', hint='힌트', example='예제',
        input='입력', output='출력', empty='(비어 있음)', time_limit='시간 제한', memory_limit='메모리 제한',
    ),
}


def paper_labels(language):
    key = {'zh': 'zh-TW', 'en-US': 'en'}.get(language, language)
    return {**get_labels(language), **_PAPER.get(key, _PAPER['en'])}
