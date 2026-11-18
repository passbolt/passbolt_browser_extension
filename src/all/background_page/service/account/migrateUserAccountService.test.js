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
import AccountEntity from "../../model/entity/account/accountEntity";
import { defaultAccountDto } from "../../model/entity/account/accountEntity.test.data";
import AccountLocalStorage from "../local_storage/accountLocalStorage";
import AccountAccountRecoveryEntity from "../../model/entity/account/accountAccountRecoveryEntity";
import { defaultAccountAccountRecoveryDto } from "../../model/entity/account/accountAccountRecoveryEntity.test.data";
import { Config } from "../../model/config";
import MigrateUserAccountService from "./migrateUserAccountService";

describe("MigrateUserAccountService", () => {
  it("MigrateUserAccountService:migrate", async () => {
    expect.assertions(2);
    // data
    const accountEntity = new AccountEntity(defaultAccountDto());
    jest.spyOn(Config, "flushUser");
    // execution
    await MigrateUserAccountService.migrate(accountEntity);
    // expectations
    expect(await AccountLocalStorage.getActiveAccount()).toStrictEqual(
      accountEntity.toDto(AccountLocalStorage.DEFAULT_CONTAIN),
    );
    expect(Config.flushUser).toHaveBeenCalled();
  });

  it("MigrateUserAccountService:migrate throw an error if not an account entity", async () => {
    expect.assertions(1);
    // data
    const accountAccountRecoveryEntity = new AccountAccountRecoveryEntity(defaultAccountAccountRecoveryDto());
    // execution
    expect(MigrateUserAccountService.migrate(accountAccountRecoveryEntity)).rejects.toThrow(TypeError);
  });
});
