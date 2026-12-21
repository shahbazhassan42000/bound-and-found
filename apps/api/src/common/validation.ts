import {
  BadRequestException,
  StandardSchemaValidationPipe,
} from '@nestjs/common';

/**
 * Checks every @Body, @Query and @Param that names a schema. Forms get back
 * which field is wrong as well as a sentence to show.
 */
export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: (issues) => {
    const fields: Record<string, string> = {};
    for (const { path = [], message } of issues) {
      const field = path
        .map((part) => String(typeof part === 'object' ? part.key : part))
        .join('.');
      if (field) fields[field] ??= message;
    }
    return new BadRequestException({
      statusCode: 400,
      message: issues[0]?.message ?? 'Check the form and try again',
      fields,
    });
  },
});
