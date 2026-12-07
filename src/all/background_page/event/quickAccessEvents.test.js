/**
 * Passbolt ~ Open source password manager for teams
 * Copyright (c) Passbolt SA (https://www.passbolt.com)
 *
 * Licensed under GNU Affero General Public License version 3 of the or any later version.
 * For full copyright and license information, please see the LICENSE.txt
 * Redistributions of files must retain the above copyright notice.
 *
 * @copyright     Copyright (c) Passbolt SA (https://www.passbolt.com)
 * @license       https://opensource.org/licenses/AGPL-3.0 AGPL License
 * @link          https://www.passbolt.com Passbolt(tm)
 * @since         5.19.0
 */
import { QuickAccessEvents } from "./quickAccessEvents";
import AccountEntity from "../model/entity/account/accountEntity";
import { defaultAccountDto } from "../model/entity/account/accountEntity.test.data";
import { defaultApiClientOptions } from "passbolt-styleguide/src/shared/lib/apiClient/apiClientOptions.test.data";
import GetPasswordDraftsController from "../controller/quickaccess/getPasswordDraftsController";
import GetPasswordDraftForSaveController from "../controller/quickaccess/getPasswordDraftForSaveController";
import RemovePasswordDraftController from "../controller/quickaccess/removePasswordDraftController";

const requestId = "8e3874ae-4b40-590b-968a-418f704b9d9a";
const passwordDraftId = "3f2f1a8e-5d3c-4b7a-9c1e-2a6b8d0e4f11";

describe("QuickAccessEvents", () => {
  let listeners;

  beforeEach(() => {
    jest.resetAllMocks();
    listeners = {};
    const worker = { port: { on: jest.fn((name, callback) => (listeners[name] = callback)) }, tab: { id: 1 } };
    QuickAccessEvents.listen(worker, defaultApiClientOptions(), new AccountEntity(defaultAccountDto()));
  });

  it("dispatches the get password drafts event to its controller", async () => {
    expect.assertions(1);
    jest.spyOn(GetPasswordDraftsController.prototype, "_exec").mockResolvedValue();

    await listeners["passbolt.quickaccess.get-password-drafts"](requestId);

    expect(GetPasswordDraftsController.prototype._exec).toHaveBeenCalledWith();
  });

  it("dispatches the get password draft for save event to its controller", async () => {
    expect.assertions(1);
    jest.spyOn(GetPasswordDraftForSaveController.prototype, "_exec").mockResolvedValue();

    await listeners["passbolt.quickaccess.get-password-draft-for-save"](requestId, passwordDraftId);

    expect(GetPasswordDraftForSaveController.prototype._exec).toHaveBeenCalledWith(passwordDraftId);
  });

  it("dispatches the remove password draft event to its controller", async () => {
    expect.assertions(1);
    jest.spyOn(RemovePasswordDraftController.prototype, "_exec").mockResolvedValue();

    await listeners["passbolt.quickaccess.remove-password-draft"](requestId, passwordDraftId);

    expect(RemovePasswordDraftController.prototype._exec).toHaveBeenCalledWith(passwordDraftId);
  });
});
