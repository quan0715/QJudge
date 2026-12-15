export interface AssessmentDomain {
  name: string;
  questions: string[];
}

export interface DomainPlan {
  revision: number;
  domains: AssessmentDomain[];
}

export interface DomainResult extends AssessmentDomain {
  maximum: number;
  average: number | null;
  questionRates: Record<string, number | null>;
  rates: Record<string, number | null>;
}

export interface MyDomainResult {
  name: string;
  count: number;
  rate: number | null;
  average: number | null;
}
