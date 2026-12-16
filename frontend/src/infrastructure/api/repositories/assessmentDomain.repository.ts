import type { DomainPlan, DomainResult, MyDomainResult } from "@/core/entities/assessmentDomain.entity";
import { httpClient, requestJson } from "../http.client";

const path = (id: string) => "/api/v1/contests/" + id + "/";

export const getDomainPlan = (id: string) =>
  requestJson<DomainPlan>(httpClient.get(path(id) + "assessment-domains/"));

export const saveDomainPlan = (id: string, plan: DomainPlan) =>
  requestJson<DomainPlan>(httpClient.put(path(id) + "assessment-domains/", plan));

export const getDomainResults = (id: string) =>
  requestJson<DomainResult[]>(httpClient.get(path(id) + "domain-results/"));

export const getMyDomainResults = (id: string) =>
  requestJson<MyDomainResult[]>(httpClient.get(path(id) + "my-domain-results/"));
