# Storybook Discovery (QJudge)

## Locations

- Colocate stories with the component as `<Component>.stories.tsx`.
- Storybook automatically loads `frontend/src/**/*.stories.tsx` through `.storybook/main.ts`; there is no manual registry.

## Minimum story set

- Add a `Playground` when a reusable component benefits from interactive visual isolation; a story is not required for every shared file.
- Add state or context stories only when they demonstrate a distinct behavior.

## Checklist

- Props that benefit from interaction are exposed through `argTypes`.
- Story count remains lean.
- The title follows the component's real layer/path and is unique.
- Changed shared/component behavior is represented by a colocated story when visual isolation adds value.

Avoid one-prop-per-story noise and fixtures that diverge from real component contracts.

The current `preview.ts` loads global styles and sets canvas backgrounds, but provides no theme decorator and does not load `shared/ui/kit/tokens.scss`. Stories of kit-styled components import the tokens themselves (see `LiveWorkbench.stories.tsx`). A dark canvas alone does not verify dark styling: wrap the story in an element with `data-carbon-theme="g100"` to switch `--qj-*`, and in Carbon `<Theme theme="g100">` when it renders Carbon components.
