import { useNavigate } from "react-router-dom";
import { useTheme } from "@/shared/ui/theme/ThemeContext";
import { NotFound } from "../components/NotFound";

/**
 * 404 Not Found Screen
 * Displayed when user navigates to a non-existent route
 */
const NotFoundScreen = () => {
  const navigate = useNavigate();
  const { theme } = useTheme();

  const handleGoBack = window.history.state?.idx > 0 ? () => navigate(-1) : undefined;

  const handleGoHome = () => {
    navigate("/classrooms");
  };

  return (
    <NotFound
      theme={theme}
      onHome={handleGoHome}
      onBack={handleGoBack}
    />
  );
};

export default NotFoundScreen;
