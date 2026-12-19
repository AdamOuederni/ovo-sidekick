import creatorJson from "../data/creator.json";
import emailsJson from "../data/emails.json";
import {
  CreatorProfileSchema,
  IncomingEmailSchema,
  type CreatorProfile,
  type IncomingEmail,
} from "./schema";

export function getCreatorProfile(): CreatorProfile {
  return CreatorProfileSchema.parse(creatorJson);
}

export function getInboxEmails(): IncomingEmail[] {
  return IncomingEmailSchema.array().parse(emailsJson);
}

export function getEmailById(emailId: string): IncomingEmail | undefined {
  return getInboxEmails().find((email) => email.id === emailId);
}
