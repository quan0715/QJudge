import { createRoot } from "react-dom/client";
import i18n from "@/i18n";
import { ExamSeatingFixture } from "./ExamSeatingFixture";

void i18n.changeLanguage("zh-TW").then(() => {
  createRoot(document.getElementById("root")!).render(<ExamSeatingFixture />);
});
