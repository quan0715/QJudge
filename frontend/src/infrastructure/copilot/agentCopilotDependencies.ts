import agentSessionRepository, { taskSessionRepository } from "@/infrastructure/api/repositories/agentSession.repository";
import chatbotRepository from "@/infrastructure/api/repositories/chatbot.repository";
import { createAgentCopilotTransport } from "./agentCopilotTransport";

export const agentCopilotTransport = createAgentCopilotTransport(
  chatbotRepository,
  agentSessionRepository,
);

export function taskCopilotDependencies(id: string) {
  const repository = taskSessionRepository(id);
  return { repository, transport: createAgentCopilotTransport(chatbotRepository, repository) };
}
