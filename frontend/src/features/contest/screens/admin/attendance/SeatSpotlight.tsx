import { CommandPalette } from "@popcornt/ui";
import { useTranslation } from "react-i18next";

export type ProjectedSeat = { name: string; position: string; page: number };

export function SeatSpotlight({ seats, choose, close, status }: {
  seats: ProjectedSeat[];
  status?: "loading" | "unavailable";
  choose: (seat: ProjectedSeat) => void;
  close: () => void;
}) {
  const { t } = useTranslation("contest");
  return (
    <CommandPalette
      open
      variant="spotlight"
      size="lg"
      onClose={close}
      label={t("projection.search")}
      searchLabel={t("projection.searchHint")}
      loading={status === "loading"}
      loadingLabel={t("seating.loading")}
      emptyLabel={t(status === "unavailable" ? "seating.projectionError" : "projection.noMatch")}
      commands={seats.map(seat => ({
        id: seat.position,
        label: seat.name,
        trailing: seat.position,
        keywords: seat.name.replace(/\s+/g, ""),
        onSelect: () => choose(seat),
      }))}
    />
  );
}
