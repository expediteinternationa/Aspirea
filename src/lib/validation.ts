import { z } from 'zod';
export const contactSchema = z.object({
  fullName: z.string().min(2, 'Please enter your full name.'),
  email: z.string().email('Enter a valid email address.'),
  phone: z.string().min(7, 'Enter a valid mobile number.'),
  message: z.string().min(10, 'Tell us a little more about your project.'),
  consent: z.boolean().refine(Boolean, 'Consent is required.'),
});
