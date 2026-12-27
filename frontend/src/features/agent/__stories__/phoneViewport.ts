/** For the parameters of a file with stories that are `ON_PHONE`. The page asks for the width of the window, so a narrow box around it would not do. */
export const phoneViewport = {
  options: {
    phone: { name: "Phone (375px)", styles: { width: "375px", height: "812px" }, type: "mobile" as const },
  },
};

export const ON_PHONE = { viewport: { value: "phone", isRotated: false } };
