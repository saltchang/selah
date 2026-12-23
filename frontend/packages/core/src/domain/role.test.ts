import { expect, test } from "vitest";
import { canChangeMusicWorks, canDeleteMusicWorks, roles } from "./role";

test("an administrator and an editor change works, and only an administrator deletes them", () => {
  expect(roles.filter(canChangeMusicWorks)).toEqual([
    "administrator",
    "editor",
  ]);
  expect(roles.filter(canDeleteMusicWorks)).toEqual(["administrator"]);
});
