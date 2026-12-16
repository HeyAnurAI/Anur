import { today, type CreatedProperties } from "@anur/core";
import { personIn } from "../committed-decisions.ts";
import { personName } from "./people.ts";

/** A new doc's owner and day (people): the person's handle, else their name. */
export async function createdBy(
  folderPath: string,
  name: string | null,
): Promise<CreatedProperties> {
  const handle = await personIn(folderPath).catch(() => null);
  return { owner: handle ?? (await personName(folderPath, name)), created: today() };
}
