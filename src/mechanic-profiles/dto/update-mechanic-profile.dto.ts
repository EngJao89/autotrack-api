import { MechanicProfileFieldsDto } from './mechanic-profile-fields.dto';

/** Partial update; `null` clears the field (except specialties → `[]`). */
export class UpdateMechanicProfileDto extends MechanicProfileFieldsDto {}
