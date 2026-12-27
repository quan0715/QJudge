import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Workspace } from "../../hooks/useWorkspace";

interface WorkspaceLinkProps extends Pick<Workspace, "leave"> {
  to: string;
  className?: string;
  children: ReactNode;
}

/** A link away from the page: what is being edited is saved before it is followed. */
export function WorkspaceLink({ to, leave, className, children }: WorkspaceLinkProps) {
  const navigate = useNavigate();
  return (
    <Link
      to={to}
      className={className}
      onClick={(event) => {
        if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        leave(() => navigate(to));
      }}
    >
      {children}
    </Link>
  );
}
