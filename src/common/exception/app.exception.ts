import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class AppException implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: string[] = ['Internal server error'];

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();

      const res: any = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
        errors = [res];
      } else {
        message = res.error || 'Error';

        if (Array.isArray(res.message)) {
          errors = res.message;
        } else if (typeof res.message === 'string') {
          errors = [res.message];
        } else {
          errors = ['An error occurred'];
        }
      }
    } else {
      // Non-HTTP errors (bcrypt, DB, etc.)
      message = 'Internal server error';
      errors = [exception?.message || 'Internal server error'];
    }

    return response.status(statusCode).json({
      status: false,
      code: statusCode,
      message,
      errors,
    });
  }
}
