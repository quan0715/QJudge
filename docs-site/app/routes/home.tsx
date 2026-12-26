import { useLoaderData } from "react-router";
import { source } from "../source.server";
import { Standalone } from "../Standalone";
export function loader() {
  return source.view(source.config.defaultLocale, source.config.defaultDoc)!;
}
export default function Home() {
  return <Standalone view={useLoaderData<typeof loader>()} home />;
}
