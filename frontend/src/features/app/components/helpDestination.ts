export function helpDestination(host: string, language?: string) {
  if (host !== "edu.q-judge.com" && host !== "q-judge.com") return null;
  return "https://help.q-judge.com/help/" + (language?.startsWith("en") ? "en/" : "");
}
