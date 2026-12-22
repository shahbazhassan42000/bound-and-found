import { z } from 'zod';
import { pageNumber, searchTerm } from '../common/search.js';
import { inviteForm } from '../librarians/librarians.service.js';
import { cityName } from '../locations/locations.service.js';

export const usersQuery = z.object({
  q: searchTerm,
  show: z.enum(['readers', 'librarians', 'on_hold', 'not_joined']).optional(),
  page: pageNumber,
});
export type UsersQuery = z.infer<typeof usersQuery>;

export const addReaderForm = inviteForm.extend({ city: cityName });
export type AddReaderForm = z.infer<typeof addReaderForm>;
