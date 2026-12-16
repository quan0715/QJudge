from apps.contests.exporters.utils import inline_markdown, render_markdown, render_open_answer_document


def test_preserves_literal_text_and_renders_explicit_math():
    document={'version':1,'nodes':[{'type':'paragraph','children':[{'type':'text','text':'*ptr* vector<int>'}]},{'type':'paragraph','children':[{'type':'text','text':'第二段 '},{'type':'math','latex':r'\frac{a}{b}'}]}]}
    html=render_open_answer_document(document)
    assert '<p>*ptr* vector&lt;int&gt;</p>' in html
    assert html.count('<p>') == 2
    assert 'class="print-math"' in html and 'data:image/svg+xml;base64,' in html
    assert r'alt="\frac{a}{b}"' in html
    assert '<em>' not in html


def test_code_blocks_preserve_indentation_and_escape_markup():
    code = "if a < b:\n    print('<tag>')"
    document = {"version": 1, "nodes": [
        {"type": "paragraph", "format": "code", "children": [{"type": "text", "text": code}]},
    ]}
    html = render_open_answer_document(document)
    assert "<pre" in html and "if a &lt; b:\n    print(" in html
    assert "&lt;tag&gt;" in html and "<tag>" not in html


def test_math_excludes_code_and_money():
    text = r'Cost $5 and $10. `$var$` <code>$raw$</code> $n_i^2$'
    html = render_markdown(text + '\n\n```\n$x$\n```\n\n    $y$')
    assert html.count('class="print-math"') == 1
    for value in ('$5 and $10', '$var$', '$raw$', '$x$', '$y$'):
        assert value in html
    assert inline_markdown(r'\(n!\) and \[x^2\]').count('class="print-math"') == 2


def test_invalid_math_keeps_escaped_readable_source():
    html = render_markdown(r'$\frac{a}{$ and $\unknown{<script>}$')
    assert r'\frac{a}{' in html and r'\unknown{&lt;script&gt;}' in html
    assert '<script>' not in html and 'print-math' not in html
