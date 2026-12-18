import {describe,expect,it} from 'vitest';
import {validateBackupHistory} from './backupHistory';
const row={anime_id:1,episode:2,minutes:24,at:100};
describe('backup viewing history',()=>{
 it('accepts older backups without history',()=>expect(validateBackupHistory(undefined,1000)).toEqual([]));
 it('deduplicates history and strips ownership fields',()=>expect(validateBackupHistory([{...row,user_id:123},row],1000)).toEqual([{...row,filler_skipped:0}]));
 it('rejects invalid and future data before writing',()=>{expect(validateBackupHistory([{...row,episode:-1}],1000)).toBeNull();expect(validateBackupHistory([{...row,at:1000000}],1000)).toBeNull();});
});
