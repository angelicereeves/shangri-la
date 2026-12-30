import type { OverviewData } from "./overviewData";

type RelationshipConnectionView =
  OverviewData["connections"][number];

interface ResourceIdentity {
  connectionId: string;
  resource: {
    ownerUserId: string;
  };
}

export function isOverviewParticipant(
  connections: readonly RelationshipConnectionView[],
  connectionId: string,
  ownerUserId: string,
): boolean {
  return connections.some(
    (connection) =>
      connection.id === connectionId &&
      connection.status === "connected" &&
      connection.participant?.userId === ownerUserId,
  );
}

export function filterOverviewParticipants<
  T extends ResourceIdentity,
>(
  resources: readonly T[],
  connections: readonly RelationshipConnectionView[],
  selectedConnectionId = "",
): T[] {
  return resources.filter(
    (resource) =>
      (!selectedConnectionId ||
        resource.connectionId === selectedConnectionId) &&
      isOverviewParticipant(
        connections,
        resource.connectionId,
        resource.resource.ownerUserId,
      ),
  );
}

export function getOverviewParticipantName(
  connections: readonly RelationshipConnectionView[],
  connectionId: string,
  ownerUserId: string,
): string {
  const connection = connections.find(
    (item) =>
      item.id === connectionId &&
      item.status === "connected" &&
      item.participant?.userId === ownerUserId,
  );

  return connection?.participant?.displayName?.trim() ||
    "Connected participant";
}
