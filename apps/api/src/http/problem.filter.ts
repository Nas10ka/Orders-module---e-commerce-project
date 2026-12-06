import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from "@nestjs/common";
export class Problem extends HttpException {
  constructor(
    status: number,
    code: string,
    message: string,
    extra: Record<string, unknown> = {},
  ) {
    super({ code, message, ...extra }, status);
  }
}
export function invalid(message: string, field = "body"): never {
  throw new Problem(400, "INVALID_REQUEST", message, {
    issues: [{ field, message }],
  });
}
@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse();
    if (error instanceof HttpException) {
      const body = error.getResponse();
      response
        .status(error.getStatus())
        .json(
          typeof body === "object" && "code" in body
            ? body
            : { code: "INVALID_REQUEST", message: error.message },
        );
    } else {
      console.error(error);
      response
        .status(503)
        .json({
          code: "RETRY_SAME_KEY",
          message: "Temporarily unavailable. Retry the same request and key.",
        });
    }
  }
}
