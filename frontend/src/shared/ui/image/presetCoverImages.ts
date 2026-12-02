export interface PresetCoverImage {
  url: string;
  label: string;
  photographer: string;
  photographerUrl: string;
}

/**
 * Curated education-themed cover images from Unsplash.
 * All images are free for commercial use under the Unsplash License.
 */
export const PRESET_COVER_IMAGES: PresetCoverImage[] = [
  {
    url: "https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1200&q=80",
    label: "Classroom",
    photographer: "NeONBRAND",
    photographerUrl: "https://unsplash.com/@neonbrand",
  },
  {
    url: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=80",
    label: "Programming",
    photographer: "John Schnobrich",
    photographerUrl: "https://unsplash.com/@johnschno",
  },
  {
    url: "https://images.unsplash.com/photo-1635070041078-e363dbe005cb?auto=format&fit=crop&w=1200&q=80",
    label: "Mathematics",
    photographer: "Dan Cristian Pădureț",
    photographerUrl: "https://unsplash.com/@dancristianp",
  },
  {
    url: "https://images.unsplash.com/photo-1532094349884-543bc11b234d?auto=format&fit=crop&w=1200&q=80",
    label: "Science",
    photographer: "Hans Reniers",
    photographerUrl: "https://unsplash.com/@hansreniers",
  },
  {
    url: "https://images.unsplash.com/photo-1481627834876-b7833e8f5570?auto=format&fit=crop&w=1200&q=80",
    label: "Library",
    photographer: "Janko Ferlič",
    photographerUrl: "https://unsplash.com/@itfeelslikefilm",
  },
  {
    url: "https://images.unsplash.com/photo-1580582932707-520aed937b7b?auto=format&fit=crop&w=1200&q=80",
    label: "School",
    photographer: "MChe Lee",
    photographerUrl: "https://unsplash.com/@mclee",
  },
  {
    url: "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1200&q=80",
    label: "Study",
    photographer: "Helloquence",
    photographerUrl: "https://unsplash.com/@helloquence",
  },
  {
    url: "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=1200&q=80",
    label: "Education",
    photographer: "Element5 Digital",
    photographerUrl: "https://unsplash.com/@element5digital",
  },
  {
    url: "https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1200&q=80",
    label: "Campus",
    photographer: "Nguyen Dang Hoang Nhu",
    photographerUrl: "https://unsplash.com/@nguyendhn",
  },
  {
    url: "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1200&q=80",
    label: "Lecture",
    photographer: "Mikael Kristenson",
    photographerUrl: "https://unsplash.com/@mikael_k",
  },
  {
    url: "https://images.unsplash.com/photo-1582719471384-894fbb16e074?auto=format&fit=crop&w=1200&q=80",
    label: "Laboratory",
    photographer: "Julia Koblitz",
    photographerUrl: "https://unsplash.com/@jkoblitz",
  },
  {
    url: "https://images.unsplash.com/photo-1546410531-bb4caa6b424d?auto=format&fit=crop&w=1200&q=80",
    label: "Chalkboard",
    photographer: "Deleece Cook",
    photographerUrl: "https://unsplash.com/@deleece",
  },
];

/** URLs of the retired preset covers; used to ignore them where they were saved as real covers. */
export const LEGACY_PRESET_COVER_URLS: readonly string[] = PRESET_COVER_IMAGES.map((image) => image.url);
