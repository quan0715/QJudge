import { useContext } from "react";
import ContestContext, { type ContestContextType } from "./ContestValueContext";

export const useContest = (): ContestContextType => {
  const context = useContext(ContestContext);
  if (context === undefined) {
    throw new Error("useContest must be used within a ContestProvider");
  }
  return context;
};

export default ContestContext;
