import {
  collection,
  doc,
} from "firebase/firestore";

import { db } from "./client";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

export function usersCollection() {
  return collection(
    db,
    COLLECTIONS.USERS
  );
}

export function userDocument(
  uid: string
) {
  return doc(
    db,
    COLLECTIONS.USERS,
    uid
  );
}

export function userPreferencesDocument(
  uid: string
) {
  return doc(
    db,
    COLLECTIONS.USERS,
    uid,
    COLLECTIONS.PREFERENCES,
    DOCUMENTS.GENERAL_PREFERENCES
  );
}

export function userOnboardingDocument(
  uid: string
) {
  return doc(
    db,
    COLLECTIONS.USERS,
    uid,
    COLLECTIONS.ONBOARDING,
    DOCUMENTS.CURRENT_ONBOARDING
  );
}

export function userPersonalizationDocument(
  uid: string
) {
  return doc(
    db,
    COLLECTIONS.USERS,
    uid,
    COLLECTIONS.PERSONALIZATION,
    DOCUMENTS.GENERAL_PERSONALIZATION
  );
}

export function userSubcollection(
  uid: string,
  collectionName: string
) {
  return collection(
    db,
    COLLECTIONS.USERS,
    uid,
    collectionName
  );
}

export function userSubcollectionDocument(
  uid: string,
  collectionName: string,
  documentId: string
) {
  return doc(
    db,
    COLLECTIONS.USERS,
    uid,
    collectionName,
    documentId
  );
}