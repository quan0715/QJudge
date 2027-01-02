import { Tag as SharedTag, type TagProps } from "@popcornt/ui";

// Labels describe categories. Workflow colours belong to StatusIndicator.
// The native span color attribute is not a category palette in beta.17.
type LabelProps = TagProps & { tone?: never; color?: never };
export const Tag: (props: LabelProps) => ReturnType<typeof SharedTag> = SharedTag;
