import axios from "axios";

import type {
  CorrectionAction,
  CorrectionStatus,
} from "../../access-corrections/schemas";
import { CorrectionReviewContractError } from "../../access-corrections/service";
import { api } from "../../../services/api";
import {
  asRequestFilters,
  underReviewFilters,
} from "../model/usageHistoryFilters";
import { searchInstitutionalUsageHistory } from "../services/institutionalUsagesService";
import {
  mileageCorrectionPageSchema,
  mileageCorrectionSchema,
  type MileageCorrection,
  type MileageCorrectionSubmission,
} from "./schemas";

const requests = "/mileage-correction-requests";

function parseRequest(
  data: unknown,
  matches: (request: MileageCorrection) => boolean,
) {
  const parsed = mileageCorrectionSchema.safeParse(data);
  if (!parsed.success || !matches(parsed.data))
    throw new CorrectionReviewContractError();
  return parsed.data;
}

/** The same key and values can be sent again: the server keeps one request. */
export async function submitMileageCorrection(
  usageId: number,
  input: MileageCorrectionSubmission,
) {
  const response = await api.post<unknown>(
    `/institutional-vehicle-usages/${usageId}/mileage-correction-requests`,
    input,
  );
  return parseRequest(
    response.data,
    (request) =>
      request.usageId === usageId && request.requestKey === input.requestKey,
  );
}

export async function findOwnMileageCorrection(requestKey: string) {
  try {
    const response = await api.get<unknown>(`${requests}/by-key/${requestKey}`);
    return parseRequest(
      response.data,
      (request) => request.requestKey === requestKey,
    );
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404)
      return null;
    throw error;
  }
}

export async function getMileageCorrection(id: number) {
  const response = await api.get<unknown>(`${requests}/${id}`);
  return parseRequest(response.data, (request) => request.id === id);
}

export async function searchMileageCorrections(
  status: CorrectionStatus | "",
  page: number,
  pageSize = 25,
) {
  const response = await api.get<unknown>(requests, {
    params: { page, pageSize, status: status || undefined },
  });
  const parsed = mileageCorrectionPageSchema.safeParse(response.data);
  if (!parsed.success) throw new CorrectionReviewContractError();
  return parsed.data;
}

/** Counts the same trips that the history shows with this filter. */
export async function countTripsUnderReview() {
  const { totalCount } = await searchInstitutionalUsageHistory({
    ...asRequestFilters(underReviewFilters()),
    pageSize: 1,
  });
  return totalCount;
}

export async function decideMileageCorrection(
  id: number,
  action: CorrectionAction,
  justification: string,
) {
  const response =
    action === "Cancel"
      ? await api.post<unknown>(`${requests}/${id}/cancellation`, {
          justification,
        })
      : await api.post<unknown>(`${requests}/${id}/decision`, {
          decision: action,
          justification,
        });
  return parseRequest(
    response.data,
    (request) => request.id === id && request.status !== "Pendente",
  );
}
