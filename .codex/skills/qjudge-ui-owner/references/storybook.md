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

## Sidebar and themes

- Put EDU Kit stories under `Shared/UI/Kit`. Keep other shared components under `Shared/UI`, `Shared/Layout` or `Shared/Settings`.
- Group product stories under `Contest`, `Copilot` or `App`. The sidebar order lives in `.storybook/preview.ts`.
- The preview loads global styles and kit tokens. The canvas background does not change the theme. Use `data-carbon-theme="g100"` for dark kit tokens and Carbon `<Theme theme="g100">` for Carbon components.
