import { Button } from "@carbon/react";
import { Home, ArrowLeft } from "@carbon/icons-react";
import type { FC } from "react";
import { ErrorPage } from "./ErrorPage";

export interface NotFoundProps {
  title?: string;
  description?: string;
  theme?: "white" | "g10" | "g90" | "g100";
  onBack?: () => void;
  onHome?: () => void;
  backLabel?: string;
  homeLabel?: string;
}

/**
 * 404 Not Found 通用版組件（Gate 1/Shared）
 * - 提供返回上一頁 / 返回首頁行為，外部注入 handler
 * - 不綁定路由，方便在不同頁面重用
 */
export const NotFound: FC<NotFoundProps> = ({
  title = "頁面不存在",
  description = "您要找的頁面可能已被移除、名稱已更改，或是暫時無法使用。",
  theme = "white",
  onBack,
  onHome,
  backLabel = "上一頁",
  homeLabel = "返回首頁",
}) => {
  return (
    <ErrorPage
      theme={theme}
      code={404}
      symbol="🔍"
      color={theme === "g100" ? "#6366f1" : "#0f62fe"}
      background={theme === "g100" ? "rgba(99, 102, 241, 0.15)" : "rgba(15, 98, 254, 0.1)"}
      title={title}
      description={description}
    >
      <Button
        kind="primary"
        size="lg"
        renderIcon={Home}
        onClick={onHome}
      >
        {homeLabel}
      </Button>

      <Button
        kind="tertiary"
        size="lg"
        renderIcon={ArrowLeft}
        onClick={onBack}
      >
        {backLabel}
      </Button>
    </ErrorPage>
  );
};

export default NotFound;
