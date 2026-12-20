import type { AchievementSummary } from './achievements';
import type { ListPrefs, ListsAudience, ProfileLinks } from './community';
import type { DmPolicy,ProfileExtra } from './community';
export interface SocialIdentity {handle:string;displayName:string}
export interface SocialSettings extends SocialIdentity {enabled:boolean;showStats:boolean;compareTaste:boolean;moderated:boolean;bio?:string;avatar?:string|null;showLists?:boolean;dmPolicy?:DmPolicy;listsAudience?:ListsAudience;listPrefs?:ListPrefs;banner?:string|null;links?:ProfileLinks;showOnline?:boolean}
export interface SocialStats {completed:number;episodes:number;rated:number;achievements?:AchievementSummary}
export interface PublicTopItem {id:number;url:string;title:string;poster:string|null}
export interface PublicTop {name:string;items:PublicTopItem[]}
export interface SocialMe {profile:SocialSettings|null;stats:SocialStats;published:number[];following:(SocialIdentity&{mutual:boolean;avatar?:string|null})[];blocked:(SocialIdentity&{blockKey:string})[]}
export interface PublicProfile extends SocialIdentity {extra?:ProfileExtra;stats:SocialStats|null;tops:PublicTop[];viewer:{own:boolean;following:boolean;mutual:boolean;incoming?:boolean;blocked:boolean;canInteract:boolean;canCompare:boolean;canBlock:boolean}}
export type TasteComparison={state:'insufficient'|'available';band?:'low'|'medium'|'high';shared?:'10–19'|'20–49'|'50+'}
export type ReportReason='spam'|'offensive'|'impersonation'|'other';
export interface SocialReport {id:number;handle:string;displayName:string;reason:ReportReason;state:'open'|'dismissed'|'hidden';moderated:boolean}

export interface FriendItem extends SocialIdentity {avatar:string|null;banner?:string|null;since:number}
export interface FriendsPage {friends:FriendItem[];incoming:FriendItem[];outgoing:FriendItem[]}
