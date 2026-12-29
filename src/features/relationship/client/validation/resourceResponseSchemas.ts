import {
  createResourceDefinitionsResponseSchema,
  createOwnedResourcesResponseSchema,
} from "@/lib/validation/relationship/resourceDiscovery";

import {
  createSharingGrantResponseSchema,
  createUpdateSharingGrantResponseSchema,
  createRevokeSharingGrantResponseSchema,
  createReshareGrantResponseSchema,
  createGetSharingGrantResponseSchema,
  createListOwnedSharingGrantsResponseSchema,
  createBulkSharingResponseSchema,
} from "@/lib/validation/relationship/sharingResponses";

import {
  createGetSharedResourceResponseSchema,
  createListSharedResourcesResponseSchema,
} from "@/lib/validation/relationship/sharedResourceResponses";

import type {
  RelationshipParsedOperationInput,
  RelationshipResponseRegistry,
} from "../relationshipResponseRegistry";

type ResourceResponseOperation =
  | "resource.definitions"
  | "resource.listOwned"
  | "sharing.create"
  | "sharing.update"
  | "sharing.revoke"
  | "sharing.reshare"
  | "sharing.get"
  | "sharing.list"
  | "sharing.bulkCreate"
  | "sharedResource.get"
  | "sharedResource.list";

type ResourceResponseFactories = {
  readonly [Operation in ResourceResponseOperation]: (
    input: RelationshipParsedOperationInput<Operation>,
    actorUserId: string,
  ) => RelationshipResponseRegistry[Operation];
};

export const resourceResponseFactories = Object.freeze({
  "resource.definitions":
    createResourceDefinitionsResponseSchema,

  "resource.listOwned":
    createOwnedResourcesResponseSchema,

  "sharing.create":
    createSharingGrantResponseSchema,

  "sharing.update":
    createUpdateSharingGrantResponseSchema,

  "sharing.revoke":
    createRevokeSharingGrantResponseSchema,

  "sharing.reshare":
    createReshareGrantResponseSchema,

  "sharing.get":
    createGetSharingGrantResponseSchema,

  "sharing.list":
    createListOwnedSharingGrantsResponseSchema,

  "sharing.bulkCreate":
    createBulkSharingResponseSchema,

  "sharedResource.get":
    createGetSharedResourceResponseSchema,

  "sharedResource.list":
    createListSharedResourcesResponseSchema,
} satisfies ResourceResponseFactories);
