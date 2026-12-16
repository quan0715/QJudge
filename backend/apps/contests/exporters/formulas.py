"""Server-side math for static print documents (WeasyPrint has no JavaScript)."""
import re
from base64 import b64encode
from xml.etree import ElementTree as ET

from markdown.extensions import Extension
from markdown.inlinepatterns import InlineProcessor
from markdown.util import AtomicString

# Keep currency pairs like "$5 and $10" and escaped dollar signs literal.
# Markdown has already protected backticks, fenced and indented code.
MATH = (
    r'(?<![\\$])(?:\$\$(?P<block>[^$]+?)\$\$'
    r'|\$(?![\s$])(?P<inline>[^$\n]+?)(?<![\s\\])\$(?![\d$])'
    r'|\\\((?P<paren>[^\n]+?)\\\)|\\\[(?P<bracket>.+?)\\\])'
)
UNSAFE = re.compile(r'\\(?:newcommand|renewcommand|providecommand|def|gdef|href|url|includegraphics|style|color|class|html\w*)\b')


def _break_terms(source: str) -> list[str]:
    """Break only at outer operators, never inside roots, fractions or groups."""
    if any(command in source for command in (r'\left', r'\right', r'\begin', r'\end')):
        return [source]
    start = depth = 0
    parts = []
    for i, char in enumerate(source):
        if char in '({[':
            depth += 1
        elif char in ')}]':
            depth -= 1
        elif depth == 0 and char in '+=' and i - start >= 20 and source[i - 1] not in '\\^_':
            parts.append(source[start:i].strip())
            start = i
    parts.append(source[start:].strip())
    return parts


def formula(source: str, display: bool = False) -> ET.Element:
    """Return only generated vector paths or a literal, escaped fallback."""
    fallback = ET.Element('span', {'class': 'formula-source', 'style': 'overflow-wrap:anywhere'})
    fallback.text = AtomicString(source)
    if (not source.strip() or len(source) > 2048 or UNSAFE.search(source)
            or source.count('{') != source.count('}') or source.count('{') > 128):
        return fallback

    import ziamath
    try:
        math = ziamath.Latex(source, size=16, inline=not display, margin=2)
        if re.search(r'\\[a-zA-Z]', math.mathmlstr()):
            return fallback
        svg = math.svgxml()
        width = float(svg.get('width')) / 16
        if width > 38:
            parts = _break_terms(source)
            if len(parts) > 1:
                style = 'display:block;text-align:center;margin:.6em auto' if display else ''
                group = ET.Element('span', {'class': 'math-lines', 'style': style})
                for part in parts:
                    term = formula(part)
                    term.tail = ' '
                    group.append(term)
                return group
        depth = (math.getyofst() - 2) / 16
        data = b64encode(ET.tostring(svg, encoding='utf-8')).decode('ascii')
    except Exception:
        # A malformed expression must not prevent downloading the entire exam.
        return fallback

    layout = ('display:block;margin:.6em auto' if display else
              f'display:inline-block;margin:0;vertical-align:{depth:.3f}em')
    return ET.Element('img', {
        'class': 'print-math', 'alt': source,
        'src': 'data:image/svg+xml;base64,' + data,
        'style': f'{layout};width:{width:.3f}em;max-width:100%;height:auto',
    })


class MathProcessor(InlineProcessor):
    def handleMatch(self, match, data):
        # Raw HTML code tags have not yet been stashed by Markdown.
        prefix = data[:match.start()].lower()
        if any(max(prefix.rfind('<' + tag + '>'), prefix.rfind('<' + tag + ' ')) > prefix.rfind('</' + tag + '>')
               for tag in ('code', 'pre')):
            return None, None, None
        source = next(value for value in match.groups() if value is not None)
        if '\x02' in source:
            return None, None, None
        return formula(source.strip(), match.lastgroup in ('block', 'bracket')), match.start(), match.end()


class PrintMath(Extension):
    def extendMarkdown(self, md):
        md.inlinePatterns.register(MathProcessor(MATH, md), 'print-math', 185)
