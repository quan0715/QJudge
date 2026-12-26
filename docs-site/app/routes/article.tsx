import { useLoaderData } from "react-router";
import { source } from "../source.server";
import { Standalone } from "../Standalone";
export function loader({
  params,
}: {
  params: Record<string, string | undefined>;
}) {
  const data = source.view(
    params.locale || "",
    (params["*"] || source.config.defaultDoc).replace(/\/$/, ""),
  );
  if (!data) throw new Response("Not found", { status: 404 });
  return data;
}
export default function Article() {
  return <Standalone view={useLoaderData<typeof loader>()} />;
}
