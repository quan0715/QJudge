"""Frozen mappings shared by migration 0002 and writes from cached clients.

Do not extend these sets when adding new icons or cover choices.
"""

ICON_REPLACEMENTS = {
    "education": "book",
    "catalog": "book",
    "portfolio": "book",
    "pen": "language",
    "microscope": "science",
    "chemistry": "science",
    "calculator": "math",
    "globe": "web",
    "earth": "web",
    "compass": "web",
    "development": "code",
    "laptop": "code",
    "treeview": "structure",
    "chartline": "chart",
    "reportdata": "chart",
    "skilllevel": "algorithm",
    "colorpalette": "design",
    "collaborate": "network",
    "tools": "chip",
    "star": "trophy",
    "rocket": "trophy"
}

PRESET_COVERS = frozenset((
    "https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1481627834876-b7833e8f5570?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1580582932707-520aed937b7b?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1582719471384-894fbb16e074?auto=format&fit=crop&w=1200&q=80",
    "https://images.unsplash.com/photo-1546410531-bb4caa6b424d?auto=format&fit=crop&w=1200&q=80",
))


class EntityAppearanceMixin:
    """Do not let a previously opened settings form restore retired values."""

    def validate_icon(self, value):
        return ICON_REPLACEMENTS.get(value, value)

    def validate_cover_url(self, value):
        return "" if value in PRESET_COVERS else value
