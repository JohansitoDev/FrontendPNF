import { Alert, AlertTitle } from "@/components/ui/alert";
import { problemMessage, type Problem } from "@/lib/problem";

/** Alerta de error de una operación con referencia de soporte (Problem Details). */
export function ProblemAlert({ title, problem, testId = "error-formulario", children }: { title: string; problem: Problem; testId?: string; children?: React.ReactNode }) {
  return (
    <Alert variant="destructive" role="alert" data-testid={testId}>
      <AlertTitle>{title}</AlertTitle>
      <p>{problemMessage(problem)}</p>
      {problem.correlationId ? <p className="mt-1 text-xs">Referencia de soporte: {problem.correlationId}</p> : null}
      {children}
    </Alert>
  );
}

export const SELECT_CLASS = "min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-60";
