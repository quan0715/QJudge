"""
Base renderer class for contest exporters.
"""
from abc import ABC, abstractmethod
from io import BytesIO
from typing import Any

from django.utils import timezone

from ..data_service import ContestDataService
from ..locales import get_labels, is_chinese
from ..utils import inline_markdown, read_export_css, render_pdf


class BaseRenderer(ABC):
    """
    Abstract base class for all renderers.
    Provides common functionality and defines the interface.
    """

    def __init__(self, contest, language: str = 'zh-TW'):
        """
        Initialize the renderer.

        Args:
            contest: Contest model instance
            language: Language code for localization
        """
        self.contest = contest
        self.language = language
        self._data_service = None
        self._labels = None

    @property
    def data_service(self) -> ContestDataService:
        """Lazy-loaded data service instance."""
        if self._data_service is None:
            self._data_service = ContestDataService(self.contest, self.language)
        return self._data_service

    @property
    def labels(self) -> dict:
        """Lazy-loaded labels dictionary."""
        if self._labels is None:
            self._labels = get_labels(self.language)
        return self._labels

    @property
    def is_chinese(self) -> bool:
        """Check if current language is Chinese."""
        return is_chinese(self.language)

    def get_label(self, key: str, default: str = '') -> str:
        """
        Get a localized label by key.

        Args:
            key: Label key
            default: Default value if key not found

        Returns:
            Localized string
        """
        return self.labels.get(key, default)

    @abstractmethod
    def export(self) -> Any:
        """
        Export the contest data.

        Returns:
            Exported data (format depends on renderer type)
        """
        pass


class BaseReportRenderer(BaseRenderer):
    """Shared page header and PDF conversion for individual reports."""

    report_css: str

    def __init__(self, contest, user, language='zh-TW', scale=1.0, include_grading=True, *, staff_copy=False):
        super().__init__(contest, language)
        self.user = user
        self.scale = max(0.5, min(2.0, scale))
        self.include_grading = include_grading
        self.staff_copy = staff_copy

    def _get_report_css(self) -> str:
        return read_export_css(self.report_css, self.scale)

    def _domain_rows(self):
        # services.__init__ loads the exporters. Defer this dependency until rendering.
        from ...services.assessment_domains import can_view_domain_report, domain_report

        if not self.include_grading:
            return []
        if not self.staff_copy and not can_view_domain_report(self.contest, self.user):
            return []
        rows = domain_report(self.contest, student_id=self.user.pk, staff_copy=self.staff_copy)
        for row in rows:
            for key in ("rate", "average"):
                value = row[key]
                row[key + '_fraction'] = value
                row[key] = "—" if value is None else f"{value:.1%}"
        return rows

    def _report_context(self) -> dict:
        return {
            'language': self.language,
            'contest_name': inline_markdown(self.contest.name),
            'student_name': self.user.username,
            'download_time': timezone.localtime().strftime('%Y/%m/%d %H:%M'),
            'report_title': self.get_label('personal_report'),
            'domain_rows': self._domain_rows(),
            'domain_labels': {key: self.get_label(key) for key in
                              ('domains', 'domain_count', 'domain_rate', 'domain_average')},
            'labels': {
                'student': self.get_label('student'),
                'generated': self.get_label('generated'),
            },
            'base_css': read_export_css('exports/report-base.css', self.scale),
            'report_css': self._get_report_css(),
        }

    @abstractmethod
    def render_html(self) -> str:
        """Add report-specific sections to the shared context."""

    def export(self) -> BytesIO:
        return render_pdf(self.render_html())
