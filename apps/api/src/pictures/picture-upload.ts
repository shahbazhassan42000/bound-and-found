import { UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

/**
 * Accepts one picture alongside a form. Vercel stops a request at 4.5 MB, so the
 * site makes photos smaller before it sends them.
 */
export const PictureUpload = (field: string) =>
  UseInterceptors(
    FileInterceptor(field, {
      storage: memoryStorage(),
      limits: { fileSize: 4 * 1024 * 1024, files: 1 },
    }),
  );
