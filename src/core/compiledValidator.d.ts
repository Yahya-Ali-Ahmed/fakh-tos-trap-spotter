import type { ErrorObject } from 'ajv';
export interface CompiledValidateFn {
  (data: unknown): boolean;
  errors?: ErrorObject[] | null;
}
declare const validate: CompiledValidateFn;
export default validate;
