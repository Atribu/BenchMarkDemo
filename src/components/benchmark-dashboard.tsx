"use client";

import Image from "next/image";
import { PriceSummary } from "./price-summary";
import { HotelManagement } from "./hotel-management";
import { useRef, useState } from "react";
import { browserBatchKey } from "@/src/lib/benchmark/browser-import-merge";
import type {
  BenchmarkCell,
  BenchmarkRequest,
  BenchmarkRunResult,
  CollectionMode,
  CollectedOffer,
  CurrencyCode,
  RoomFeatures,
  SecondaryOffer,
  BrowserImportedOffer,
  BenchmarkErrorCode,
  OtaKey,
  ProviderDescriptor,
  ReliabilityMetrics,
  ReportScopeDefinition,
  ScopeKey,
} from "@/src/lib/benchmark/types";
import { nightCount } from "@/src/lib/benchmark/request";
import { benchmarkCsv } from "@/src/lib/benchmark/export";
import type { BenchmarkXlsxPayload } from "@/src/lib/benchmark/xlsx-export";
import {
  buildCollectionPlan,
  supportedProviderKeysForScopes,
} from "@/src/lib/benchmark/collection-plan";
import { withBasePath } from "@/src/lib/base-path";
import {
  benchmarkErrorLabel,
  benchmarkStatusLabel,
} from "@/src/lib/benchmark/status";
import { offerConditions } from "@/src/lib/ota/offer-matching";
import { formatCurrency, formatDateTime } from "@/src/lib/utils/format";
import {
  HOTEL_CATALOG,
  getHotelDefinition,
} from "@/src/lib/hotels/catalog";

interface BenchmarkDashboardProps {
  today: string;
  defaultRequest: BenchmarkRequest;
  providerCatalog: ProviderDescriptor[];
  scopeCatalog: ReportScopeDefinition[];
  managedSourceReady?: boolean;
}

type Section = "benchmark" | "hotels" | "channels";
type ExcelReferencePrices = Record<string, string>;
type ExcelSelectedRooms = Record<string, boolean>;
type AdditionalDateRange = {
  id: string;
  checkIn: string;
  checkOut: string;
};
const MAIN_PANEL_URL = process.env.NEXT_PUBLIC_MAIN_PANEL_URL || "/";
type IconName =
  | "grid"
  | "hotel"
  | "channels"
  | "arrow"
  | "download"
  | "check"
  | "clock"
  | "external"
  | "back";

function Icon({
  name,
  className = "",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, React.ReactNode> = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    hotel: (
      <>
        <path d="M4 21V6l8-3 8 3v15" />
        <path d="M9 21v-4h6v4M8 8h1m3 0h1m3 0h1M8 12h1m3 0h1m3 0h1" />
      </>
    ),
    channels: (
      <>
        <circle cx="6" cy="6" r="3" />
        <circle cx="18" cy="18" r="3" />
        <path d="M9 6h6a3 3 0 0 1 3 3v6M6 9v9h9" />
      </>
    ),
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    download: <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5" />,
    check: <path d="m5 12 4 4L19 6" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    external: <path d="M14 3h7v7m0-7L10 14M10 4H4v16h16v-6" />,
    back: <path d="m15 18-6-6 6-6M9 12h11" />,
  };
  return (
    <svg
      className={`icon ${className}`}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

const CHANNEL_INFO: Record<
  OtaKey,
  { label: string; detail: string; type: "beta" | "setup" }
> = {
  schauinsland: {
  label: "Hotel-only · Beta",
  detail:
    "Schauinsland Reisen GraphQL üzerinden yalnızca SLR operatörüne ait " +
    "uçaksız konaklama tekliflerini okur. EUR toplam fiyat, 2 yetişkin, " +
    "kesin tarih ve oda kategorisi doğrulanır. " +
    "Eşleşmeyen oda kategorileri manuel kontrole bırakılır.",
  type: "beta",
},

  anextour: {
  label: "Hotel-only · Beta",
  detail:
    "ANEX Tour Nur Hotel akışından yalnızca ANEX operatörünün kesin tarihli, 1 oda / 2 yetişkin EUR toplam fiyatları alınır. Otel ve oda kimliği doğrulanmayan teklifler karşılaştırmaya girmez.",
  type: "beta",
},
  tui: {
    label: "Hotel-only · Beta",
    detail:
      "Uçaksız konaklama tekliflerini okur. Tarih, oda ve manzara eşleşmeyen teklifleri karşılaştırmaya almaz.",
    type: "beta",
  },
  holidaycheck: {
    label: "Hotel-only · Beta",
    detail:
      "Seçilen tarihlerdeki uçaksız teklifleri kontrol eder. Tarayıcı erişimi ve oda eşleşmesine bağlıdır.",
    type: "beta",
  },
  booking: {
    label: "Doğrulama gerekli",
    detail:
      "Doğrudan erişim Türkiye yönlendirmesine takılabilir. HolidayCheck'teki Booking.com etiketli teklifler varsa ayrı ek kaynak bölümünde gösterilir; doğrudan Booking fiyatı sayılmaz.",
    type: "setup",
  },
  expedia: {
    label: "Doğrulama gerekli",
    detail:
      "Doğrudan oda sorgusu doğrulama ekranına takılabilir. HolidayCheck'teki Expedia etiketli teklifler varsa ayrı ek kaynak bölümünde gösterilir; doğrudan Expedia fiyatı sayılmaz.",
    type: "setup",
  },
  loveholidays: {
    label: "Erişim & eşleştirme",
    detail:
      "Beach ve Queen için GBP ve EUR Hotel Only otel kimlikleri tanımlı. Oda toplamlarını okur; otomatik erişim doğrulamasına takılabilir.",
    type: "setup",
  },
  onthebeach: {
    label: "Hotel-only · Beta",
    detail:
      "Birleşik Krallık pazarı. Hotel Only formunda 2–28 gece ve 1 oda / 2 yetişkin toplamını GBP olarak okur. CAPTCHA doğrulaması otomatik sorguyu engelleyebilir; uçaklı veya kişi başı fiyat kullanılmaz.",
    type: "beta",
  },
  pegastour: {
    label: "Hotel-only · Beta",
    detail:
      "Port Nature ve SY Hotels için PEGAS Touristik Rusya tekliflerini okur. Kesin tarih, " +
      "1 oda / 2 yetişkin, RUB ve All Inclusive toplamı doğrulanır; uçuşlu paket " +
      "ve gecelik fiyatlar kullanılmaz. RUB kaynak fiyatı TCMB kuruyla EUR karşılığıyla gösterilir.",
    type: "beta",
  },
  restplatzboerse: {
    label: "Hotel-only · Canlı API",
    detail:
      "Miramare Beach, Miramare Queen, Port Nature ve SY Hotels için Restplatzbörse tekliflerini okur. Kesin tarih, " +
      "2 yetişkin, EUR ve All Inclusive pansiyon doğrulanır; kişi başı fiyat " +
      "yerine güncel iki yetişkin konaklama toplamı gösterilir.",
    type: "beta",
  },
  stayforlong: {
    label: "Hotel-only · Canlı API",
    detail:
      "Miramare Beach, Miramare Queen ve Port Nature için Stayforlong Almanya tekliflerini okur. Kesin tarih, " +
      "1 oda / 2 yetişkin, EUR, All Inclusive ve vergiler doğrulanır; " +
      "güncel konaklama toplamı bookingRules ile yeniden kontrol edilir.",
    type: "beta",
  },
check24: {
  label: "Hotel-only · Beta",
  detail:
    "CHECK24 Almanya üzerinden Miramare Beach, Miramare Queen, Port Nature ve SY Hotels için " +
    "canlı konaklama fiyatları toplanır. " +
    "Oda adı, manzara, kişi sayısı, tarih, pansiyon ve " +
    "toplam fiyatı eşleşen teklifler oda tablosuna alınır. " +
    "Belirsiz oda eşdeğerlikleri alternatif teklif olarak kalır.",
  type: "beta",
},
  coraltravel: {
    label: "Hotel-only · Beta",
    detail:
      "Miramare Beach Almanya / EUR akışında, Port Nature ise " +
      "Rusya / RUB kaynağında tutulur. RUB kaynak fiyatı korunur ve panelde " +
      "TCMB resmi günlük satış kuruyla EUR karşılığı gösterilir; " +
      "yalnızca doğrulanmış hotel-only teklifler kabul edilir.",
    type: "beta",
  },
  dertour: {
    label: "Hotel-only · Canlı SSR",
    detail:
      "DERTOUR Almanya sayfasındaki Nur Hotel akışından yalnızca DERTOUR ve ITS operatörlerinin kesin tarihli, 1 oda / 2 yetişkin EUR konaklama toplamlarını okur. Oda adı ve pansiyon doğrulanmayan teklifler karşılaştırmaya alınmaz.",
    type: "beta",
  },

};

export function buildPortfolios(scopeCatalog: ReportScopeDefinition[]) {
  const hotelCount = new Set(scopeCatalog.map((scope) => scope.hotelKey)).size;
  const options: { value: string; label: string; scopes: ScopeKey[] }[] = [
    {
      value: "all",
      label: `${hotelCount} otel · Tüm pazarlar`,
      scopes: scopeCatalog.map((scope) => scope.id),
    },
  ];

  const miramareEuropeScopes = scopeCatalog.filter((scope) =>
    ["beach-eu", "queen-eu"].includes(scope.id),
  );
  if (miramareEuropeScopes.length === 2) {
    options.push({
      value: "miramare-eu",
      label: "Miramare Beach + Miramare Queen · Avrupa",
      scopes: miramareEuropeScopes.map((scope) => scope.id),
    });
  }

  for (const currency of ["EUR", "GBP", "RUB"] as const) {
    const scopes = scopeCatalog.filter((scope) => scope.currency === currency);
    if (scopes.length > 1) {
      options.push({
        value: `all-${currency.toLowerCase()}`,
        label: `${new Set(scopes.map((scope) => scope.hotelKey)).size} otel · ${scopes[0].marketLabel}`,
        scopes: scopes.map((scope) => scope.id),
      });
    }
  }

  options.push(
    ...scopeCatalog.map((scope) => ({
      value: scope.id,
      label: `${scope.hotelName} · ${scope.marketLabel}`,
      scopes: [scope.id],
    })),
  );
  return options;
}

function shortDate(date: string) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

function excelReferenceKey(
  scopeId: string,
  windowId: string,
  roomId: string,
) {
  return [scopeId, windowId, roomId].join("::");
}

function sourceUrl(hint: string) {
  const match = hint.match(/https:\/\/[^\s|]+/);
  if (!match || /[{}]/.test(match[0])) return null;
  try {
    return new URL(match[0]).href;
  } catch {
    return null;
  }
}

function roomFeatureLabel(features: RoomFeatures) {
  const views = {
    land: "Kara",
    garden: "Bahçe",
    sea: "Deniz",
    "partial-sea": "Yan/kısmi deniz",
    unknown: "Manzara belirsiz",
  };
  return `${views[features.view]} · ${features.balcony === "yes" ? "Balkonlu" : features.balcony === "no" ? "Balkonsuz" : "Balkon bilgisi yok"}`;
}

function AlternativeOfferCard({
  offer,
  providers,
  advertisedName,
  browserImport = false,
}: {
  offer: CollectedOffer;
  providers: ProviderDescriptor[];
  advertisedName?: string;
  browserImport?: boolean;
}) {
  const url = sourceUrl(offer.sourceHint);
  return (
    <article className="alternativeOfferCard">
      <div className="alternativeOfferPrice">
        <span>
          {advertisedName ??
            providers.find((provider) => provider.key === offer.providerKey)
              ?.name ??
            offer.providerKey}
        </span>
        {offer.conversion ? (
          <div className="convertedPriceBlock">
            <strong>
              {formatCurrency(
                offer.conversion.convertedAmount,
                offer.conversion.convertedCurrency,
              )}
            </strong>
            <small className="originalCurrencyPrice">
              {formatCurrency(
                offer.conversion.originalAmount,
                offer.conversion.originalCurrency,
              )}{" "}
              · TCMB {offer.conversion.rateDate}
            </small>
          </div>
        ) : (
          <strong>{formatCurrency(offer.price, offer.currency)}</strong>
        )}
      </div>
      {advertisedName && (
        <p className="secondarySourceBadge">
          Kaynak: HolidayCheck · doğrudan OTA doğrulaması değil
        </p>
      )}
      {browserImport && (
        <p className="browserSourceBadge">
          Tarayıcıdan aktarıldı · otomatik sorgu değil
        </p>
      )}
      <h4>{offer.roomName}</h4>
      <p>{roomFeatureLabel(offer.roomFeatures)}</p>
      <p>
        <b>{offer.terms.board}</b>
        {offer.terms.operator ? ` · ${offer.terms.operator}` : ""}
      </p>
      <p className="alternativeReason">{offer.matchReason}</p>
      {offer.terms.cashback && (
        <p className="cashbackNote">
          {formatCurrency(
            offer.terms.cashback.amount,
            offer.terms.cashback.currency,
          )}{" "}
          koşullu cashback; toplamdan düşülmedi.
        </p>
      )}
      <details className="rateConditions">
        <summary>İptal, vergi ve teklif koşulları</summary>
        <p>{offerConditions(offer.terms)}</p>
      </details>
      <small>Kontrol: {formatDateTime(offer.observedAt)} · İstanbul</small>
      {url && (
        <a className="sourceLink" href={url} target="_blank" rel="noreferrer">
          Tarihli kaynak aramasını aç <Icon name="external" />
        </a>
      )}
    </article>
  );
}

function BrowserOfferSection({
  offers,
  providers,
  onRemove,
}: {
  offers: BrowserImportedOffer[];
  providers: ProviderDescriptor[];
  onRemove: (key: string) => void;
}) {
  const groups = new Map<string, BrowserImportedOffer[]>();
  for (const offer of offers) {
    const key = browserBatchKey(offer);
    groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  return (
    <section
      className="scopeReport"
      id="browser-offers"
      aria-label="Tarayıcıdan aktarılan teklifler"
    >
      <div className="alternativeOffers">
        <span className="eyebrow">
          KULLANICI BAŞLATIMLI · OTOMATİK SORGUDAN AYRI
        </span>
        <h3>Tarayıcıdan aktarılan teklifler</h3>
        <p className="alternativeIntro">
          Bu fiyatlar kullanıcı tarafından sağlanan dosyadan okunmuştur; kaynak
          gerçekliği sunucudan doğrulanmaz. Otomatik başarı ve oda kapsamasına
          dahil değildir. Kontrol saatindeki ekran kaydıdır; açık rapor
          kendiliğinden yenilenmez.
        </p>
        {[...groups].map(([key, group]) => (
          <section className="secondaryOfferGroup" key={key}>
            <h4>
              {group[0].hotelName} /{" "}
              {providers.find((p) => p.key === group[0].providerKey)?.name}{" "}
              <small>{group.length} teklif</small>
            </h4>
            <p>
              {shortDate(group[0].checkIn)} → {shortDate(group[0].checkOut)} ·{" "}
              {group[0].nights} gece · 1 oda / 2 yetişkin · {group[0].currency}
            </p>
            <button className="textButton" onClick={() => onRemove(key)}>
              Bu aktarımı rapordan kaldır
            </button>
            <div className="alternativeOfferGrid">
              {group.slice(0, 6).map((offer) => (
                <AlternativeOfferCard
                  key={offer.id}
                  offer={offer}
                  providers={providers}
                  browserImport
                />
              ))}
            </div>
            {group.length > 6 && (
              <details className="moreAlternatives">
                <summary>
                  Diğer {group.length - 6} tarayıcı teklifini göster
                </summary>
                <div className="alternativeOfferGrid">
                  {group.slice(6).map((offer) => (
                    <AlternativeOfferCard
                      key={offer.id}
                      offer={offer}
                      providers={providers}
                      browserImport
                    />
                  ))}
                </div>
              </details>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}

function SecondaryOfferSection({
  offers,
  providers,
}: {
  offers: SecondaryOffer[];
  providers: ProviderDescriptor[];
}) {
  const groups = new Map<string, SecondaryOffer[]>();
  for (const offer of offers) {
    const key = `${offer.hotelKey}:${offer.windowId}:${offer.advertisedProviderKey}`;
    groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  return (
    <section
      className="scopeReport secondaryOffersReport"
      id="secondary-offers"
      aria-label="Ek kaynak OTA teklifleri"
    >
      <div className="alternativeOffers">
        <span className="eyebrow">EK KAYNAK · DOĞRUDAN ERİŞİMDEN AYRI</span>
        <h3>HolidayCheck üzerinden OTA teklifleri</h3>
        <p className="alternativeIntro">
          Seçili OTA etiketiyle HolidayCheck&apos;te görülen uçaksız
          toplamlar. Doğrudan OTA fiyatı veya kesin müsaitlik değildir; oda
          kapsamasına ve başarı sayısına eklenmez. Kaynak EUR fiyatlarıdır,
          GBP&apos;ye çevrilmez. HolidayCheck ayrıca seçildiyse bu teklifler
          onun sonuçlarında da bulunabilir.
        </p>
        {[...groups].map(([key, group]) => {
          const first = group[0];
          const name =
            providers.find(
              (provider) => provider.key === first.advertisedProviderKey,
            )?.name ?? first.advertisedProviderKey;
          return (
            <section
              className="secondaryOfferGroup"
              key={key}
              aria-label={`${first.hotelName} ${name} ek kaynak teklifleri`}
            >
              <h4>
                {first.hotelName} / {name} <small>{group.length} teklif</small>
              </h4>
              <p className="alternativeIntro">
                {shortDate(first.checkIn)} → {shortDate(first.checkOut)} ·{" "}
                {first.nights} gece · 1 oda / 2 yetişkin · {first.currency}
              </p>
              <div className="alternativeOfferGrid">
                {group.slice(0, 3).map((offer) => (
                  <AlternativeOfferCard
                    key={offer.id}
                    offer={offer}
                    providers={providers}
                    advertisedName={name}
                  />
                ))}
              </div>
              {group.length > 3 && (
                <details className="moreAlternatives">
                  <summary>
                    {name}: diğer {group.length - 3} ek kaynak teklifini göster
                  </summary>
                  <div className="alternativeOfferGrid">
                    {group.slice(3).map((offer) => (
                      <AlternativeOfferCard
                        key={offer.id}
                        offer={offer}
                        providers={providers}
                        advertisedName={name}
                      />
                    ))}
                  </div>
                </details>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function RateCell({
  cell,
  currency,
  secondaryOfferCount = 0,
}: {
  cell: BenchmarkCell;
  currency: CurrencyCode;
  secondaryOfferCount?: number;
}) {
  const url = cell.dataMode === "live" ? sourceUrl(cell.sourceHint) : null;
  const available = cell.status === "available";
  return (
    <td className={`rateCell ${available ? "priceAvailable" : "muted"}`}>
      <span
        className={`rateStatus ${cell.captureMethod === "manual-browser" ? "manual" : available ? "received" : ""}`}
      >
        <span className="statusDot" />
        {benchmarkStatusLabel(cell)}
      </span>
      {cell.conversion ? (
        <div className="convertedRateValue">
          <strong className={available ? "rateValue" : "rateValue unconfirmed"}>
            {formatCurrency(
              cell.conversion.convertedAmount,
              cell.conversion.convertedCurrency,
            )}
          </strong>
          <small className="originalCurrencyPrice">
            {formatCurrency(
              cell.conversion.originalAmount,
              cell.conversion.originalCurrency,
            )}{" "}
            · TCMB {cell.conversion.rateDate}
          </small>
        </div>
      ) : (
        <strong className={available ? "rateValue" : "rateValue unconfirmed"}>
          {formatCurrency(cell.scrapedPrice, currency)}
        </strong>
      )}
      {!available && (
        <span className="rateNote">
          {cell.scrapedPrice !== null
            ? "Fiyat doğrulanamadı"
            : "Doğrulanmış fiyat yok"}
        </span>
      )}
      {cell.offerDescription && (
        <span className="rateDetail">{cell.offerDescription}</span>
      )}
      {cell.roomFeatures && (
        <span className="rateDetail">
          {roomFeatureLabel(cell.roomFeatures)}
        </span>
      )}
      {cell.terms?.cashback && (
        <span className="rateDetail cashbackNote">
          {formatCurrency(cell.terms.cashback.amount, currency)} koşullu
          cashback; toplamdan düşülmedi.
        </span>
      )}
      {cell.observedAt && (
        <span className="rateDetail manualTimestamp">
          Kontrol: {formatDateTime(cell.observedAt)} · İstanbul saati
        </span>
      )}
      {cell.captureMethod === "manual-browser" && available && (
        <span className="rateDetail">
          Anlık otomatik sorgu değil; kaydedilmiş site kontrolü.
        </span>
      )}
      {cell.offerConditions && (
        <details className="rateConditions">
          <summary>Teklif koşulları</summary>
          <p>{cell.offerConditions}</p>
        </details>
      )}
      {!available && (
        <span className="rateDetail">
          {cell.reason ??
            (cell.status === "sold_out"
              ? "Bu kanalda seçilen tarihler için teklif bulunamadı."
              : "Oda fiyatı doğrulanamadı. Ayrıntılar rapor uyarılarında.")}
        </span>
      )}
      {url && (
        <a className="sourceLink" href={url} target="_blank" rel="noreferrer">
          Kaynak aramasını aç <Icon name="external" />
        </a>
      )}
      {secondaryOfferCount > 0 && (
        <a className="sourceLink secondarySourceLink" href="#secondary-offers">
          Ek kaynakta {secondaryOfferCount} teklif var; ayrı incele
        </a>
      )}
    </td>
  );
}

const RELIABILITY_LABELS = {
  strong: "Güçlü",
  partial: "Kısmi",
  weak: "Zayıf",
} as const;

function ReliabilitySummaryCard({
  name,
  summary,
}: {
  name: string;
  summary: ReliabilityMetrics;
}) {
  const leadingErrors = (
    Object.entries(summary.errorCounts) as [BenchmarkErrorCode, number][]
  )
    .sort((left, right) => right[1] - left[1])
    .slice(0, 2);
  const hasQueryTelemetry =
    summary.queryAttemptCount + summary.queryNotRunCount > 0;
  const score = hasQueryTelemetry
    ? summary.queryReliabilityPct
    : summary.reliabilityPct;
  const level = hasQueryTelemetry ? summary.queryLevel : summary.level;

  return (
    <article className="reliabilityCard">
      <div className="reliabilityCardHeading">
        <strong>{name}</strong>
        <span className={`reliabilityBadge ${level}`}>
          {RELIABILITY_LABELS[level]}
        </span>
      </div>
      <div className="reliabilityScore">
        <strong>%{score}</strong>
        <span>
          {hasQueryTelemetry
            ? `${summary.queryResponseCount}/${summary.queryAttemptCount} kaynak yanıtı`
            : `${summary.resolvedCount}/${summary.attemptedCount} oda sonucu`}
        </span>
      </div>
      <div
        className="reliabilityBar"
        role="progressbar"
        aria-label={`${name} sorgu güvenilirliği`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={score}
      >
        <i style={{ width: `${score}%` }} />
      </div>
      {hasQueryTelemetry && (
        <p className="queryAttemptBreakdown">
          {summary.queryCompletedCount} tamamlandı · {summary.queryPartialCount}{" "}
          kısmi · {summary.queryFailureCount} başarısız
          {summary.queryNotRunCount > 0 &&
            ` · ${summary.queryNotRunCount} çalıştırılmadı`}
        </p>
      )}
      <p>
        Oda kapsamı %{summary.reliabilityPct} · {summary.verifiedPriceCount}{" "}
        otomatik fiyat
        {summary.manualPriceCount > 0 &&
          ` · ${summary.manualPriceCount} elle doğrulama`}
        {` · ${summary.noInventoryCount} teklif yok`}
      </p>
      {(summary.reviewCount > 0 || summary.technicalFailureCount > 0) && (
        <p className="reliabilityIssues">
          {summary.reviewCount} inceleme · {summary.technicalFailureCount}{" "}
          teknik hata
        </p>
      )}
      {leadingErrors.length > 0 && (
        <ul>
          {leadingErrors.map(([errorCode, count]) => (
            <li key={errorCode}>
              {benchmarkErrorLabel(errorCode)}: {count}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function ReliabilityPanel({ report }: { report: BenchmarkRunResult }) {
  const summaries = report.reliability ?? [];
  const hotelSummaries = report.hotelReliability ?? [];
  const diagnostics = report.collectionDiagnostics ?? [];
  const contractIssueCount = diagnostics.reduce(
    (total, diagnostic) => total + diagnostic.contractIssues.length,
    0,
  );
  const collectorEvidenceCount = diagnostics.reduce(
    (total, diagnostic) =>
      total + diagnostic.validationEvidenceCounts.collector,
    0,
  );
  const derivedEvidenceCount = diagnostics.reduce(
    (total, diagnostic) =>
      total + diagnostic.validationEvidenceCounts.derived,
    0,
  );
  if (report.mode !== "live" || summaries.length === 0) return null;

  return (
    <section
      className="reliabilityPanel"
      aria-labelledby="reliability-heading"
    >
      <header>
        <div>
          <p className="eyebrow">CANLI SORGU SAĞLIĞI</p>
          <h3 id="reliability-heading">Kanal sorgu güvenilirliği</h3>
        </div>
        <p>
          Kaynak yanıtı oranı kanal–otel–tarih çalışmasını ölçer. Oda kapsamı
          ayrıca gösterilir; tek bağlantı hatası oda sayısı kadar çoğaltılmaz.
        </p>
      </header>
      {!!report.validationFunnel?.length && (
        <section className="validationFunnel" aria-label="Doğrulama hunisi">
          <div className="validationFunnelHeading">
            <div>
              <h4>Doğrulama hunisi</h4>
              <p>
                Collector kanıtı bulunmayan adımlar güvenli tarafta kalınarak
                belirsiz gösterilir.
              </p>
            </div>
            {diagnostics.length > 0 && (
              <p className="contractSummary">
                {diagnostics.length} collector sonucu · {collectorEvidenceCount}{" "}
                doğrudan / {derivedEvidenceCount} merkezi kanıt
                {contractIssueCount > 0 &&
                  ` · ${contractIssueCount} sözleşme ihlali elendi`}
              </p>
            )}
          </div>
          <div className="validationFunnelGrid">
            {report.validationFunnel.map((stage, index) => (
              <article className="validationStage" key={stage.stage}>
                <span>{String(index + 1).padStart(2, "0")}</span>
                <strong>{stage.label}</strong>
                <p>{stage.passedCount} geçti</p>
                <small>
                  {stage.failedCount > 0 && `${stage.failedCount} kaldı`}
                  {stage.failedCount > 0 &&
                    (stage.emptyCount > 0 || stage.unknownCount > 0) &&
                    " · "}
                  {stage.emptyCount > 0 &&
                    `${stage.emptyCount} teklif yok`}
                  {stage.emptyCount > 0 && stage.unknownCount > 0 && " · "}
                  {stage.unknownCount > 0 &&
                    `${stage.unknownCount} belirsiz`}
                  {stage.failedCount === 0 &&
                    stage.emptyCount === 0 &&
                    stage.unknownCount === 0 &&
                    "Ek kontrol yok"}
                </small>
              </article>
            ))}
          </div>
        </section>
      )}
      <h4>Kanallar</h4>
      <div className="reliabilityGrid">
        {summaries.map((summary) => (
          <ReliabilitySummaryCard
            key={summary.providerKey}
            name={summary.providerName}
            summary={summary}
          />
        ))}
      </div>
      {hotelSummaries.length > 0 && (
        <div className="hotelReliabilitySection">
          <h4>Oteller</h4>
          <div className="reliabilityGrid hotelReliabilityGrid">
            {hotelSummaries.map((summary) => (
              <ReliabilitySummaryCard
                key={summary.hotelKey}
                name={summary.hotelName}
                summary={summary}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function BenchmarkDashboard({
  today,
  defaultRequest,
  providerCatalog,
  scopeCatalog,
  managedSourceReady = false,
}: BenchmarkDashboardProps) {
  const portfolios = buildPortfolios(scopeCatalog);
  const visibleHotels = HOTEL_CATALOG.filter((hotel) =>
    scopeCatalog.some((scope) => scope.hotelKey === hotel.key),
  );
  const visibleHotelCount = new Set(scopeCatalog.map((scope) => scope.hotelKey))
    .size;
  const [section, setSection] = useState<Section>("benchmark");
  const [report, setReport] = useState<BenchmarkRunResult | null>(null);
  const [selectedProviders, setSelectedProviders] = useState(
    defaultRequest.providerKeys.filter((key) =>
      supportedProviderKeysForScopes(
        defaultRequest.scopeKeys,
        providerCatalog,
      ).includes(key),
    ),
  );
  const [selectedScopes, setSelectedScopes] = useState(
    defaultRequest.scopeKeys,
  );
  const [checkIn, setCheckIn] = useState(
    defaultRequest.customWindow?.checkIn ?? "",
  );
  const [checkOut, setCheckOut] = useState(
    defaultRequest.customWindow?.checkOut ?? "",
  );
  const [additionalDateRanges, setAdditionalDateRanges] = useState<
    AdditionalDateRange[]
  >([]);
  const additionalDateSequence = useRef(1);
  const [runningMode, setRunningMode] = useState<CollectionMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastSelection, setLastSelection] = useState("");
  const [excelDialogOpen, setExcelDialogOpen] = useState(false);
  const [excelReferencePrices, setExcelReferencePrices] =
    useState<ExcelReferencePrices>({});
  const [excelSelectedRooms, setExcelSelectedRooms] =
    useState<ExcelSelectedRooms>({});
  const [excelPricesConfirmed, setExcelPricesConfirmed] = useState(false);
  const [excelExporting, setExcelExporting] = useState(false);
  const [excelExportError, setExcelExportError] = useState<string | null>(null);
  const runLock = useRef(false);
  function navigate(nextSection: Section) {
    setSection(nextSection);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  const isRunning = runningMode !== null;
  const nights = nightCount(checkIn, checkOut);
  const queryWindows = [
    { checkIn, checkOut },
    ...additionalDateRanges.map(({ checkIn: start, checkOut: end }) => ({
      checkIn: start,
      checkOut: end,
    })),
  ];
  const queryWindowNights = queryWindows.map((window) =>
    nightCount(window.checkIn, window.checkOut),
  );
  const allQueryWindowsValid = queryWindowNights.every(Boolean);
  const hasPastQueryWindow = queryWindows.some(
    (window) => window.checkIn < today,
  );
  const criteria = {
    providerKeys: selectedProviders,
    scopeKeys: selectedScopes,
    customWindow: queryWindows[0],
    ...(queryWindows.length > 1 ? { customWindows: queryWindows } : {}),
  };
  const selectionKey = JSON.stringify(criteria);
  const selectionChanged = !!report && selectionKey !== lastSelection;
  const collectionPlan = buildCollectionPlan(
    scopeCatalog.filter((scope) => selectedScopes.includes(scope.id)),
    providerCatalog.filter((provider) =>
      selectedProviders.includes(provider.key),
    ),
    scopeCatalog,
  );
  const availableProviderKeys = supportedProviderKeysForScopes(
    selectedScopes,
    providerCatalog,
  );
  const canRun =
    allQueryWindowsValid &&
    !hasPastQueryWindow &&
    selectedProviders.length > 0 &&
    !isRunning;
  const manualCount =
    report?.scopes.reduce(
      (total, scope) =>
        total +
        scope.windows.reduce(
          (sum, window) =>
            sum +
            window.rows.reduce(
              (count, room) =>
                count +
                room.entries.filter(
                  (entry) => entry.captureMethod === "manual-browser",
                ).length,
              0,
            ),
          0,
        ),
      0,
    ) ?? 0;

  const excelReferenceFields =
    report?.scopes.flatMap((scope) =>
      scope.windows.flatMap((window) =>
        window.rows.map((room) => ({
          key: excelReferenceKey(scope.id, window.id, room.roomId),
          hotelName: scope.hotelName,
          marketLabel: scope.marketLabel,
          currency: scope.currency,
          checkIn: window.checkIn,
          checkOut: window.checkOut,
          nights: window.nights,
          roomName: room.roomName,
        })),
      ),
    ) ?? [];
  const excelPricesValid =
    excelReferenceFields.some(({ key }) => excelSelectedRooms[key]) &&
    excelReferenceFields
      .filter(({ key }) => excelSelectedRooms[key])
      .every(({ key }) => {
      const value = Number(excelReferencePrices[key]);
      return Number.isFinite(value) && value > 0;
    });
  const selectedExcelRoomCount = excelReferenceFields.filter(
    ({ key }) => excelSelectedRooms[key],
  ).length;

  const check24MatchedCount =
    report?.scopes.reduce(
      (scopeTotal, scope) =>
        scopeTotal +
        scope.windows.reduce(
          (windowTotal, window) =>
            windowTotal +
            window.rows.reduce(
              (rowTotal, row) =>
                rowTotal +
                row.entries.filter(
                  (entry) =>
                    entry.providerKey === "check24" &&
                    entry.status === "available" &&
                    entry.scrapedPrice !== null,
                ).length,
              0,
            ),
          0,
        ),
      0,
    ) ?? 0;

  const check24ManualCandidates =
    report?.scopes.reduce(
      (scopeTotal, scope) =>
        scopeTotal +
        scope.windows.reduce(
          (windowTotal, window) =>
            windowTotal +
            (window.alternativeOffers ?? []).filter(
              (offer) =>
                offer.providerKey === "check24" &&
                offer.matchReason.startsWith(
                  "Manuel oda eşleşme incelemesi gerekiyor.",
                ),
            ).length,
          0,
        ),
      0,
    ) ?? 0;

  const check24PriceCount =
    check24MatchedCount + check24ManualCandidates;


  const portfolio =
    portfolios.find(
      (option) => option.scopes.join(",") === selectedScopes.join(","),
    )?.value ?? portfolios[0].value;

  function selectPortfolio(value: string) {
    const scopes = portfolios.find((option) => option.value === value)!.scopes;
    setSelectedScopes(scopes);
    if (scopes.length !== 1) setAdditionalDateRanges([]);
    setSelectedProviders(
      supportedProviderKeysForScopes(scopes, providerCatalog),
    );
  }

  function addDateRange() {
    if (selectedScopes.length !== 1 || queryWindows.length >= 5) return;
    additionalDateSequence.current += 1;
    setAdditionalDateRanges((current) => [
      ...current,
      {
        id: `date-range-${additionalDateSequence.current}`,
        checkIn: "",
        checkOut: "",
      },
    ]);
  }

  function updateAdditionalDateRange(
    id: string,
    field: "checkIn" | "checkOut",
    value: string,
  ) {
    setAdditionalDateRanges((current) =>
      current.map((range) =>
        range.id === id ? { ...range, [field]: value } : range,
      ),
    );
  }

  function removeAdditionalDateRange(id: string) {
    setAdditionalDateRanges((current) =>
      current.filter((range) => range.id !== id),
    );
  }

  async function runBenchmark() {
    const mode: CollectionMode = "live";
    if (!canRun || runLock.current) return;
    runLock.current = true;
    setExcelDialogOpen(false);
    setExcelReferencePrices({});
    setExcelSelectedRooms({});
    setExcelPricesConfirmed(false);
    setExcelExportError(null);
    setRunningMode(mode);
    setError(null);
    try {
      const response = await fetch(withBasePath("/api/benchmark/run"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...criteria, mode } satisfies BenchmarkRequest),
      });
      const responseText = await response.text();
      let result: BenchmarkRunResult | { error?: string };
      try {
        result = JSON.parse(responseText) as
          | BenchmarkRunResult
          | { error?: string };
      } catch {
        throw new Error(
          response.status >= 500
            ? "Ana panelin Benchmark bağlantısı sorgu tamamlanmadan kesildi. Proxy zaman aşımı ayarını kontrol edin."
            : "Benchmark sunucusu geçersiz bir yanıt döndürdü.",
        );
      }
      if (!response.ok)
        throw new Error(
          "error" in result && result.error
            ? result.error
            : "Rapor tamamlanamadı.",
        );
      setReport(result as BenchmarkRunResult);
      setLastSelection(selectionKey);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Bağlantı kurulamadı. Tekrar deneyin.",
      );
    } finally {
      runLock.current = false;
      setRunningMode(null);
    }
  }

  function exportReport() {
    if (!report) return;
    const url = URL.createObjectURL(
      new Blob([benchmarkCsv(report)], { type: "text/csv;charset=utf-8;" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `dgtlface-benchmark-${report.mode}-${report.runId}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openExcelDialog() {
    if (!report) return;
    setExcelReferencePrices({});
    setExcelSelectedRooms(
      Object.fromEntries(excelReferenceFields.map(({ key }) => [key, true])),
    );
    setExcelPricesConfirmed(false);
    setExcelExportError(null);
    setExcelDialogOpen(true);
  }

  function updateExcelReferencePrice(key: string, value: string) {
    setExcelReferencePrices((current) => ({ ...current, [key]: value }));
    setExcelPricesConfirmed(false);
    setExcelExportError(null);
  }

  function updateExcelRoomSelection(key: string, selected: boolean) {
    setExcelSelectedRooms((current) => ({ ...current, [key]: selected }));
    setExcelPricesConfirmed(false);
    setExcelExportError(null);
  }

  function selectAllExcelRooms(selected: boolean) {
    setExcelSelectedRooms(
      Object.fromEntries(
        excelReferenceFields.map(({ key }) => [key, selected]),
      ),
    );
    setExcelPricesConfirmed(false);
    setExcelExportError(null);
  }

  async function exportExcelReport() {
    if (!report || !excelPricesValid || excelExporting) return;
    setExcelExporting(true);
    setExcelPricesConfirmed(false);
    setExcelExportError(null);
    const payload = {
      runId: report.runId,
      generatedAt: report.generatedAt,
      groups: report.scopes.flatMap((scope) =>
        scope.windows.map((window) => ({
          hotelName: scope.hotelName,
          marketLabel: scope.marketLabel,
          currency: scope.currency,
          checkIn: window.checkIn,
          checkOut: window.checkOut,
          nights: window.nights,
          rooms: window.rows
            .filter((room) =>
              Boolean(
                excelSelectedRooms[
                  excelReferenceKey(scope.id, window.id, room.roomId)
                ],
              ),
            )
            .map((room) => ({
              roomName: room.roomName,
              referencePrice: Number(
                excelReferencePrices[
                  excelReferenceKey(scope.id, window.id, room.roomId)
                ],
              ),
              entries: room.entries.map((entry) => ({
                providerName: entry.providerName,
                price: entry.scrapedPrice,
                status: entry.status,
                sourceHint: entry.sourceHint,
              ...(typeof entry.reason === "string"
                ? { reason: entry.reason }
                : {}),
              })),
            })),
        })),
      ).filter((group) => group.rooms.length > 0),
    } satisfies BenchmarkXlsxPayload;

    try {
      const response = await fetch(withBasePath("/api/benchmark/export/xlsx"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? "Excel dosyası oluşturulamadı.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `dgtlface-fiyat-karsilastirma-${report.runId}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExcelPricesConfirmed(true);
    } catch (cause) {
      setExcelExportError(
        cause instanceof Error
          ? cause.message
          : "Excel dosyası oluşturulamadı.",
      );
    } finally {
      setExcelExporting(false);
    }
  }

  const navItems: {
    id: Section;
    label: string;
    icon: IconName;
    number: string;
  }[] = [
    { id: "benchmark", label: "Benchmark", icon: "grid", number: "01" },
    {
      id: "hotels",
      label: "Otel yönetimi",
      icon: "hotel",
      number: "02",
    },
    {
      id: "channels",
      label: "OTA bağlantıları",
      icon: "channels",
      number: "03",
    },
  ];

  return (
    <div className="appShell">
      <aside className="sidebar">
        <a
          className="brandLink"
          href="https://dgtlface.com/tr/"
          target="_blank"
          rel="noreferrer"
          aria-label="DGTLFACE web sitesi"
        >
          <Image
            src={withBasePath("/brand/dgtlface-logo.svg")}
            alt="DGTLFACE"
            width={220}
            height={55}
            priority
          />
        </a>
        <div className="workspaceLabel">
          <span className="tinyRule" /> HOSPITALITY INTELLIGENCE
        </div>
        <nav className="mainNav" aria-label="Ana menü">
          <a className="navItem mainPanelNav" href={MAIN_PANEL_URL}>
            <Icon name="back" />
            <span>Ana panel</span>
            <small>00</small>
          </a>
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`navItem ${section === item.id ? "active" : ""}`}
              aria-current={section === item.id ? "page" : undefined}
              onClick={() => navigate(item.id)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              <small>{item.number}</small>
            </button>
          ))}
        </nav>
        <div className="portfolioCard">
          <span className="eyebrow">OTEL PORTFÖYÜ</span>
          {visibleHotels.map((hotel) => (
            <div key={hotel.key}>
              <span className="hotelMonogram">{hotel.shortCode}</span>
              <p>
                {hotel.name}
                <small>
                  {hotel.scopes.map((scope) => scope.marketLabel).join(" & ")}
                </small>
              </p>
            </div>
          ))}
        </div>
        <div className="sidebarFoot">
          <span className="brandGradientLine" />
          <p>
            Better data.
            <br />
            <strong>Better decisions.</strong>
          </p>
          <span>DGTLFACE / BENCHMARK v0.2</span>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <span className="breadcrumb">Otel Portföyü</span>
            <span className="crumbDivider">/</span>
            <strong>
              {navItems.find((item) => item.id === section)?.label}
            </strong>
          </div>
          <div className="topbarActions">
            <a
              className="mainPanelLink"
              href={MAIN_PANEL_URL}
            >
              <Icon name="back" />
              Ana panele dön
            </a>
            <span className="environmentBadge">
              <span className="statusDot" /> Geliştirme sürümü
            </span>
          </div>
        </header>

        {section === "benchmark" && (
          <div className="pageEnter">
            <section className="hero">
              <div>
                <p className="eyebrow">HOTEL BENCHMARK / DGTLFACE</p>
                <h1>
                  Fiyatı görün.
                  <br />
                  <span>Farkı yönetin.</span>
                </h1>
                <p className="heroLead">
                  {visibleHotelCount} otel. Tek bakış. Seçtiğiniz tarihlerdeki
                  <br className="desktopBreak" /> uçaksız OTA fiyatlarını aynı
                  raporda karşılaştırın.
                </p>
              </div>
              <div className="heroArt" aria-hidden="true">
                <div className="orbit orbitOne" />
                <div className="orbit orbitTwo" />
                <div className="orbit orbitThree" />
                <div className="orbitCore">
                  <span>DF</span>
                  <small>BENCHMARK</small>
                </div>
                <span className="orbitLabel orbitLabelOne">DATA</span>
                <span className="orbitLabel orbitLabelTwo">INSIGHT</span>
                <span className="orbitPoint" />
              </div>
              <div className="heroCorner">
                DESIGNED FOR HOSPITALITY<span>01 / BENCHMARK</span>
              </div>
            </section>

            <section className="queryPanel" aria-labelledby="query-heading">
              <div className="panelHeading">
                <div>
                  <span className="stepNumber">01</span>
                  <h2 id="query-heading">Sorgunuzu oluşturun</h2>
                </div>
                <span className="quietLabel">
                  Sadece otel · 1 oda · 2 yetişkin · {queryWindows.length} tarih
                </span>
              </div>
              <fieldset disabled={isRunning} className="queryFields">
                <legend className="srOnly">Otel, tarih ve OTA seçimi</legend>
                <div className="inputRow">
                  <label className="field portfolioField">
                    <span>Otel & tercih edilen pazar</span>
                    <select
                      value={portfolio}
                      onChange={(event) => selectPortfolio(event.target.value)}
                    >
                      {portfolios.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Giriş tarihi</span>
                    <input
                      type="date"
                      value={checkIn}
                      onChange={(event) => setCheckIn(event.target.value)}
                      aria-describedby="date-help"
                    />
                  </label>
                  <label className="field">
                    <span>Çıkış tarihi</span>
                    <input
                      type="date"
                      value={checkOut}
                      onChange={(event) => setCheckOut(event.target.value)}
                      aria-describedby="date-help"
                    />
                  </label>
                  <div className="nightCount">
                    <Icon name="clock" />
                    <strong>{nights ?? "–"}</strong>
                    <span>gece</span>
                  </div>
                </div>
                <div id="date-help" className="dateHelp">
                  {!allQueryWindowsValid
                    ? "1–60 gece arasında geçerli bir giriş ve çıkış tarihi seçin."
                    : hasPastQueryWindow
                      ? "Fiyat almak için bugün veya ileri bir giriş tarihi seçin."
                      : `${queryWindows.length} tarih aralığı sorgulanacak. Fiyatlar kişi başı veya gecelik değil, seçilen konaklamanın toplamıdır.`}
                </div>
                {additionalDateRanges.length > 0 && (
                  <div className="additionalDateRanges">
                    {additionalDateRanges.map((range, index) => {
                      const rangeNights = nightCount(range.checkIn, range.checkOut);
                      return (
                        <div className="additionalDateRow" key={range.id}>
                          <span className="dateRangeNumber">{index + 2}</span>
                          <label className="field">
                            <span>Giriş tarihi</span>
                            <input
                              type="date"
                              value={range.checkIn}
                              onChange={(event) =>
                                updateAdditionalDateRange(
                                  range.id,
                                  "checkIn",
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                          <label className="field">
                            <span>Çıkış tarihi</span>
                            <input
                              type="date"
                              value={range.checkOut}
                              onChange={(event) =>
                                updateAdditionalDateRange(
                                  range.id,
                                  "checkOut",
                                  event.target.value,
                                )
                              }
                            />
                          </label>
                          <div className="nightCount">
                            <Icon name="clock" />
                            <strong>{rangeNights ?? "–"}</strong>
                            <span>gece</span>
                          </div>
                          <button
                            type="button"
                            className="removeDateRangeButton"
                            onClick={() => removeAdditionalDateRange(range.id)}
                            aria-label={`${index + 2}. tarih aralığını kaldır`}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div className="dateRangeActions">
                  <button
                    type="button"
                    className="textButton"
                    onClick={addDateRange}
                    disabled={selectedScopes.length !== 1 || queryWindows.length >= 5}
                  >
                    + Tarih aralığı ekle
                  </button>
                  <small>
                    {selectedScopes.length !== 1
                      ? "Çoklu tarih için tek bir otel ve pazar seçin."
                      : `En fazla 5 tarih aralığı · ${queryWindows.length}/5`}
                  </small>
                </div>
                <div className="channelSelectorHeading">
                  <span>Karşılaştırılacak kanallar</span>
                  <small>
                    {selectedProviders.length} / {availableProviderKeys.length}{" "}
                    seçili
                  </small>
                  <button
                    type="button"
                    className="textButton"
                    disabled={
                      isRunning ||
                      availableProviderKeys.length === 0 ||
                      availableProviderKeys.every((key) =>
                        selectedProviders.includes(key),
                      )
                    }
                    onClick={() => setSelectedProviders(availableProviderKeys)}
                  >
                    Tüm OTA'ları seç
                  </button>
                </div>
                <div className="channelChips">
                  {providerCatalog.map((provider) => {
                    const available = availableProviderKeys.includes(
                      provider.key,
                    );
                    return (
                      <label
                        key={provider.key}
                        className={`channelChip ${selectedProviders.includes(provider.key) ? "selected" : ""} ${available ? "" : "unavailable"}`}
                        title={
                          available
                            ? CHANNEL_INFO[provider.key].detail
                            : "Seçilen otel ve pazar için desteklenmiyor."
                        }
                      >
                        <input
                          type="checkbox"
                          aria-label={provider.name}
                          checked={selectedProviders.includes(provider.key)}
                          disabled={isRunning || !available}
                          onChange={() =>
                            setSelectedProviders((current) =>
                              current.includes(provider.key)
                                ? current.filter(
                                    (key) => key !== provider.key,
                                  )
                                : [...current, provider.key],
                            )
                          }
                        />
                        <span className="checkboxMark">
                          <Icon name="check" />
                        </span>
                        <span>{provider.name}</span>
                      </label>
                    );
                  })}
                </div>
                <p className="dateHelp">
                  Yalnızca seçilen otel ve pazarı doğrudan destekleyen kanallar
                  sorgulanır. Pazar değiştiğinde uygun kanallar otomatik seçilir;
                  başka ülke veya para birimine yönlendirme yapılmaz.
                </p>
                {collectionPlan.warnings.length > 0 && (
                  <details className="rateConditions routingNotes">
                    <summary>
                      Seçime dahil edilmeyen kanallar (
                      {collectionPlan.warnings.length})
                    </summary>
                    {collectionPlan.warnings.map((warning) => (
                      <p key={warning}>{warning}</p>
                    ))}
                  </details>
                )}
              </fieldset>
              <div className="queryActions">
                <p>
                  <span className="statusDot" />
                  Seçilebilir olması, kanalın canlı erişiminin doğrulandığı
                  anlamına gelmez.
                  <button
                    className="textButton"
                    onClick={() => navigate("channels")}
                  >
                    Kanal durumları <Icon name="arrow" />
                  </button>
                </p>
                <div className="actionButtons">
                  <button
                    className="primaryButton"
                    disabled={!canRun}
                    onClick={() => void runBenchmark()}
                  >
                    {runningMode === "live" ? (
                      <>
                        <span className="spinner" /> Fiyatlar alınıyor…
                      </>
                    ) : (
                      <>
                        Fiyatları getir <Icon name="arrow" />
                      </>
                    )}
                  </button>
                </div>
              </div>
              {error && (
                <div className="errorNotice" role="alert">
                  {error}
                  {report && " Aşağıda önceki rapor gösteriliyor."}
                </div>
              )}
            </section>

            <div className="runAnnouncement" role="status" aria-live="polite">
              {isRunning
                ? "Seçilen kanallar kontrol ediliyor. Canlı sorgu birkaç dakika sürebilir; bu sırada yeni sorgu başlatılmaz."
                : report
                  ? `Sorgu tamamlandı. ${report.summary.availableRateCount} eşleşen oda fiyatı, ${report.summary.alternativeOfferCount ?? 0} diğer oda/tarife teklifi, ${report.secondaryOffers?.length ?? 0} ek kaynak teklifi.`
                  : ""}
            </div>

            <section
              className="resultsSection"
              aria-labelledby="results-heading"
              aria-busy={isRunning}
            >
              <div className="resultsHeading">
                <div>
                  <p className="eyebrow">THE BIG PICTURE</p>
                  <h2 id="results-heading">Benchmark raporu</h2>
                </div>
                <div className="resultExportActions">
                  <button
                    className="exportButton"
                    onClick={exportReport}
                    disabled={!report || isRunning}
                  >
                    <Icon name="download" /> CSV indir
                  </button>
                  <button
                    className="exportButton excelExportButton"
                    onClick={openExcelDialog}
                    disabled={!report || isRunning}
                  >
                    <Icon name="download" /> Excel çıktısı al
                  </button>
                </div>
              </div>
              {report && (
                <div
                  className={`reportNotice ${report.mode === "mock" ? "demoNotice" : "liveNotice"}`}
                >
                  <span className="reportMode">
                    {report.mode === "mock"
                      ? "DEMO"
                      : report.collectionMethod === "browser-import"
                        ? "TARAYICI AKTARIMI"
                        : manualCount
                          ? "CANLI + ELLE KONTROL"
                          : "CANLI SORGU"}
                  </span>
                  <span>
                    {report.mode === "mock"
                      ? "Örnek veriler gösteriliyor. Bunlar OTA'lardan alınmış gerçek fiyatlar değildir."
                      : report.collectionMethod === "browser-import"
                        ? "Otomatik OTA sorgusu yapılmadı. Kullanıcı başlatımlı teklifler aşağıdaki tarayıcı aktarımı bölümündedir."
                        : `Son sorgu: ${formatDateTime(report.generatedAt)}. ${manualCount ? `${manualCount} hücre kaydedilmiş elle kontrol içeriyor; güncellik için hücredeki kontrol saatine bakın.` : "Eşleşmeyen sonuçlar karşılaştırma dışındadır."}`}
                  </span>
                </div>
              )}
              {selectionChanged && (
                <p className="staleNotice">
                  Seçimler değişti. Aşağıdaki rapor önceki sorguya aittir;
                  güncellemek için fiyatları yeniden getirin.
                </p>
              )}
              <div className="statGrid">
                <article className="statCard">
                  <span>
                    {report?.mode === "mock"
                      ? "Örnek fiyat"
                      : "Eşleşen oda fiyatı"}
                  </span>
                  <div>
                    <strong>
                      {report
                        ? String(report.summary.availableRateCount).padStart(
                            2,
                            "0",
                          )
                        : "–"}
                    </strong>
                    <small>
                      / {report?.summary.expectedRateCount ?? "–"} sonuç
                    </small>
                  </div>
                  <p>Oda ve tarih bazında</p>
                </article>
                <article className="statCard">
                  <span>Veri kapsamı</span>
                  <div>
                    <strong>
                      {report ? `%${report.summary.coveragePct}` : "–"}
                    </strong>
                    <span className="miniBars" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                  <p>Oda satırlarının doluluk oranı</p>
                </article>
                <article className="statCard">
                  <span>Diğer oda / tarife fiyatları</span>
                  <div>
                    <strong>
                      {report
                        ? String(
                            report.summary.alternativeOfferCount ?? 0,
                          ).padStart(2, "0")
                        : "–"}
                    </strong>
                  </div>
                  <p>Sitelerde bulunan diğer teklifler</p>
                </article>
                <article className="statCard">
                  <span>Kontrol edilecek</span>
                  <div>
                    <strong>
                      {report
                        ? String(report.summary.missingCount).padStart(2, "0")
                        : "–"}
                    </strong>
                    <span className="metricMark">
                      <Icon name="clock" />
                    </span>
                  </div>
                  <p>Eksik veya doğrulanamayan fiyat</p>
                </article>
              </div>


{report && check24PriceCount > 0 && (
  <div
    className="reportNotice"
    aria-label="CHECK24 oda eşleşme adayları"
  >
    <strong>CHECK24 oda adayları:</strong>{" "}
    {check24PriceCount} fiyat bulundu ·{" "}
    <strong>{check24MatchedCount} eşleşen fiyat</strong>
    {" · "}
    {check24ManualCandidates} manuel inceleme
    <p>
      Bu fiyatlar gerçek CHECK24 aramasından alınmıştır.
      Oda adı, manzara, tarih, kişi sayısı, pansiyon ve
      toplam fiyat kontrollerini geçen teklifler oda
      tablosuna dahil edilir. Belirsiz oda eşdeğerlikleri
      alternatif teklif olarak manuel incelemede kalır.
    </p>
  </div>
)}


              {!report ? (
                <div className="emptyReport">
                  <div className="emptyIcon">
                    <Icon name="grid" />
                  </div>
                  <p className="eyebrow">İLK RAPORUNUZU OLUŞTURUN</p>
                  <h3>Karşılaştırma burada başlar.</h3>
                  <p>
                    Otel, tarih ve kanallarınızı seçin.
                    <br />
                    Fiyatlar geldiğinde oda bazındaki sonuçları burada
                    göreceksiniz.
                  </p>
                  <div className="emptySteps">
                    <span>
                      01 <b>Tarih seçin</b>
                    </span>
                    <i />
                    <span>
                      02 <b>Fiyatları getirin</b>
                    </span>
                    <i />
                    <span>
                      03 <b>Karşılaştırın</b>
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <PriceSummary report={report} />
                  <p className="referenceNotice">
                    Fiyatlar{" "}
                    {report.mode === "mock" ? "örnek verilerdir; " : ""}1 oda, 2
                    yetişkin için konaklama toplamıdır, uçak dahil değildir. Oda
                    eşleşmesi aynı tarife anlamına gelmez; pansiyon, iptal ve
                    vergileri kontrol edin. Cashback toplamdan düşülmez. Kaynak
                    bağlantıları tarihli aramayı açar; belirli bir teklifi veya
                    fiyatı garanti etmez.
                    {!!report.summary.alternativeOfferCount && (
                      <>
                        {" "}
                        Ayrıca{" "}
                        <strong>
                          {report.summary.alternativeOfferCount} alternatif
                          teklif
                        </strong>{" "}
                        bulundu; oda kapsamasına dahil edilmedi.
                      </>
                    )}
                  </p>
                  <ReliabilityPanel report={report} />
                  {!!report.secondaryOffers?.length && (
                    <p className="reportNotice secondarySourceNotice">
                      Doğrudan erişimden ayrı olarak HolidayCheck üzerinden{" "}
                      <strong>
                        {report.secondaryOffers.length} OTA teklifi
                      </strong>{" "}
                      bulundu.{" "}
                      <a href="#secondary-offers">
                        Ek kaynak fiyatlarını incele
                      </a>
                    </p>
                  )}
                  {!!report.browserOffers?.length && (
                    <BrowserOfferSection
                      offers={report.browserOffers}
                      providers={report.providers}
                      onRemove={(key) =>
                        setReport((current) =>
                          current
                            ? {
                                ...current,
                                browserOffers: current.browserOffers?.filter(
                                  (offer) => browserBatchKey(offer) !== key,
                                ),
                              }
                            : current,
                        )
                      }
                    />
                  )}
                  {report.scopes.map((scope) => (
                    <article className="scopeReport" key={scope.id}>
                      <header className="scopeHeading">
                        <div>
                          <span className="hotelIndex">
                            {scope.hotelShortCode ??
                              getHotelDefinition(scope.hotelKey).shortCode}
                          </span>
                          <div>
                            <h3>{scope.hotelName}</h3>
                            <p>
                              {scope.marketLabel} <span>/</span>{" "}
                              {scope.currency} <span>/</span> Sadece konaklama
                            </p>
                          </div>
                        </div>
                        <span className="scopeChannelCount">
                          {scope.providers.length} kanal
                        </span>
                      </header>
                      {scope.windows.map((window) => (
                        <div key={window.id}>
                          <div className="windowLabel">
                            <Icon name="clock" />
                            <strong>
                              {shortDate(window.checkIn)} <span>→</span>{" "}
                              {shortDate(window.checkOut)}
                            </strong>
                            <span>{window.nights} gece · 2 yetişkin</span>
                          </div>
                          <p className="tableScrollHint">
                            Tüm kanallar için tabloyu yatay kaydırın{" "}
                            <Icon name="arrow" />
                          </p>
                          <div
                            className="tableScroll"
                            tabIndex={0}
                            role="region"
                            aria-label={`${scope.hotelName} fiyat karşılaştırması`}
                          >
                            <table>
                              <caption className="srOnly">
                                {scope.hotelName}, {window.nights} gece,{" "}
                                {scope.currency} toplam konaklama fiyatları
                              </caption>
                              <thead>
                                <tr>
                                  <th scope="col">Oda kategorisi</th>
                                  {scope.providers.map((provider) => (
                                    <th key={provider.key} scope="col">
                                      {provider.name}
                                      <small>Konaklama toplamı</small>
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {window.rows.map((room) => (
                                  <tr key={room.roomId}>
                                    <th scope="row">
                                      <span
                                        className={`roomView ${room.roomId.endsWith("sea") ? "seaView" : "landView"}`}
                                      />
                                      <strong>
                                        {room.roomName.replace(
                                          "Manzarali",
                                          "Manzaralı",
                                        )}
                                      </strong>
                                      <small>1 oda · 2 yetişkin</small>
                                    </th>
                                    {room.entries.map((entry) => (
                                      <RateCell
                                        key={entry.providerKey}
                                        cell={entry}
                                        currency={scope.currency}
                                        secondaryOfferCount={
                                          report.secondaryOffers?.filter(
                                            (offer) =>
                                              offer.hotelKey ===
                                                scope.hotelKey &&
                                              offer.windowId === window.id &&
                                              offer.advertisedProviderKey ===
                                                entry.providerKey,
                                          ).length ?? 0
                                        }
                                      />
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {!!window.alternativeOffers?.length && (
                            <section
                              className="alternativeOffers"
                              aria-label={`${scope.hotelName} alternatif teklifler`}
                            >
                              <header>
                                <div>
                                  <span className="eyebrow">
                                    DİĞER GERÇEK FİYATLAR
                                  </span>
                                  <h3>
                                    Alternatif teklifler{" "}
                                    <small>
                                      {window.alternativeOffers.length}
                                    </small>
                                  </h3>
                                </div>
                              </header>
                              <p className="alternativeIntro">
                                Aynı tarihler, {window.nights} gece, 1 oda ve 2
                                yetişkin. Farklı/belirsiz oda özellikleri veya
                                ek tarife seçenekleri; ana oda fiyatı yerine
                                kullanılmaz.
                              </p>
                              <div className="alternativeOfferGrid">
                                {window.alternativeOffers
                                  .slice(0, 6)
                                  .map((offer) => (
                                    <AlternativeOfferCard
                                      key={offer.id}
                                      offer={offer}
                                      providers={scope.providers}
                                    />
                                  ))}
                              </div>
                              {window.alternativeOffers.length > 6 && (
                                <details className="moreAlternatives">
                                  <summary>
                                    Diğer {window.alternativeOffers.length - 6}{" "}
                                    teklifi göster
                                  </summary>
                                  <div className="alternativeOfferGrid">
                                    {window.alternativeOffers
                                      .slice(6)
                                      .map((offer) => (
                                        <AlternativeOfferCard
                                          key={offer.id}
                                          offer={offer}
                                          providers={scope.providers}
                                        />
                                      ))}
                                  </div>
                                </details>
                              )}
                            </section>
                          )}
                          {(report.hotelPrices ?? []).some(
                            (price) =>
                              price.scopeKey === scope.id &&
                              price.windowId === window.id,
                          ) && (
                            <aside className="hotelPriceNotice">
                              <strong>
                                Google Hotels: otel başlangıç fiyatları
                              </strong>
                              <p>
                                Bu tutarlar oda/pansiyon eşleşmesi değildir;
                                yukarıdaki oda karşılaştırmasına ve başarı
                                sayısına dahil edilmez.
                              </p>
                              {(report.hotelPrices ?? [])
                                .filter(
                                  (price) =>
                                    price.scopeKey === scope.id &&
                                    price.windowId === window.id,
                                )
                                .map((price) => (
                                  <p key={price.providerKey}>
                                    {price.providerName}:{" "}
                                    {new Intl.NumberFormat("tr-TR", {
                                      style: "currency",
                                      currency: price.currency,
                                    }).format(price.price)}{" "}
                                    toplam · 2 yetişkin ·{" "}
                                    <a
                                      href={price.sourceUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Google Hotels kaynağı
                                    </a>{" "}
                                    · {price.collectedVia === "serpapi" ? "SerpAPI ile otomatik · " : ""}{formatDateTime(price.observedAt)}
                                  </p>
                                ))}
                            </aside>
                          )}
                        </div>
                      ))}
                    </article>
                  ))}
                  {!!report.secondaryOffers?.length && (
                    <SecondaryOfferSection
                      offers={report.secondaryOffers}
                      providers={report.providers}
                    />
                  )}
                  {report.warnings.length > 0 && (
                    <details className="warningsPanel">
                      <summary>
                        <span className="warningCount">
                          {report.warnings.length}
                        </span>{" "}
                        Veri kalitesi & bağlantı notları{" "}
                        <span>Ayrıntıları göster</span>
                      </summary>
                      <ul>
                        {report.warnings.map((warning, index) => (
                          <li key={index}>{warning}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
            </section>
          </div>
        )}

        {section === "channels" && (
          <section className="pageEnter detailPage">
            <p className="eyebrow">CONNECTION CENTER</p>
            <h1>
              Her kanalın
              <br />
              <span>durumu net.</span>
            </h1>
            <p className="pageLead">
              Entegrasyon kabiliyeti, aktif bağlantı garantisi değildir. Gerçek
              erişim durumu her sorguda yeniden kontrol edilir.
            </p>
            <p className="referenceNotice">
              {managedSourceReady
                ? "Ek fiyat servisi: SerpAPI anahtarı tanımlı. Eksik kanallar için Google Hotels sorgulanır; teklif bulunması ve tüm OTA'ların kapsanması garanti değildir."
                : "Ek fiyat servisi henüz bağlı değil. SerpAPI ücretsiz hesap anahtarı sunucuya eklendiğinde aynı Fiyatları getir düğmesiyle çalışacak; dosya veya eklenti gerekmez."}
            </p>
            <div className="channelGrid">
              {providerCatalog.map((provider) => {
                const info = CHANNEL_INFO[provider.key];
                const reliability = report?.reliability?.find(
                  (summary) => summary.providerKey === provider.key,
                );
                const cells =
                  report?.mode === "live"
                    ? (report.scopes.flatMap((scope) =>
                        scope.windows.flatMap((window) =>
                          window.rows.flatMap((room) =>
                            room.entries.filter(
                              (entry) => entry.providerKey === provider.key,
                            ),
                          ),
                        ),
                      ) ?? [])
                    : [];
                return (
                  <article className="channelCard" key={provider.key}>
                    <div className="channelCardTop">
                      <span className="providerLetter">
                        {provider.shortName.slice(0, 1)}
                      </span>
                      <span className={`channelState ${info.type}`}>
                        {info.label}
                      </span>
                    </div>
                    <h2>{provider.name}</h2>
                    <p>{info.detail}</p>
                    <div className="channelMarkets">
                      {scopeCatalog
                        .filter((scope) =>
                          provider.supportedScopes.includes(scope.id),
                        )
                        .filter(
                          (scope, index, scopes) =>
                            scopes.findIndex(
                              (candidate) =>
                                candidate.marketLabel === scope.marketLabel &&
                                candidate.currency === scope.currency,
                            ) === index,
                        )
                        .map(
                          (scope) => `${scope.marketLabel} / ${scope.currency}`,
                        )
                        .join(" · ")}
                    </div>
                    <footer>
                      {reliability &&
                        reliability.queryAttemptCount +
                          reliability.queryNotRunCount >
                          0 && (
                        <span className={`channelReliability ${reliability.queryLevel}`}>
                          Sorgu güvenilirliği %{reliability.queryReliabilityPct}{" "}
                          · {RELIABILITY_LABELS[reliability.queryLevel]}
                        </span>
                        )}
                      {cells.length
                        ? `${cells.filter((cell) => cell.status === "available" && cell.captureMethod !== "manual-browser").length} otomatik fiyat · ${cells.filter((cell) => cell.captureMethod === "manual-browser").length} elle kontrol kaydı / ${cells.length} sonuç`
                        : "Son raporda canlı sonuç yok"}
                      {!!report?.secondaryOffers?.some(
                        (offer) => offer.advertisedProviderKey === provider.key,
                      ) && (
                        <span className="secondarySourceBadge">
                          {
                            report.secondaryOffers.filter(
                              (offer) =>
                                offer.advertisedProviderKey === provider.key,
                            ).length
                          }{" "}
                          teklif HolidayCheck üzerinden; doğrudan OTA erişimi
                          değil
                        </span>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>
            <div className="setupNote">
              <Icon name="channels" />
              <p>
                Proxy tek başına yeterli değil. Erişim sağlandıktan sonra doğru
                otel, tarih, oda, pansiyon ve toplam fiyat eşleşmesini de
                doğrulamamız gerekiyor. Bağlantı bilgileri sunucu ortam
                değişkenlerinde tutulmalı, panelde paylaşılmamalı.
              </p>
            </div>
          </section>
        )}

        {section === "hotels" && (
          <HotelManagement providerCatalog={providerCatalog} />
        )}

        {excelDialogOpen && report && (
          <div
            className="excelDialogBackdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setExcelDialogOpen(false);
              }
            }}
          >
            <section
              className="excelDialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="excel-dialog-title"
            >
              <header className="excelDialogHeader">
                <div>
                  <p className="eyebrow">FİYAT KARŞILAŞTIRMA RAPORU</p>
                  <h2 id="excel-dialog-title">Excel çıktısı al</h2>
                  <p>
                    Her oda için otelin kendi satış fiyatını girin. OTA farkları
                    bu fiyatlara göre hesaplanacaktır.
                  </p>
                </div>
                <button
                  type="button"
                  className="excelDialogClose"
                  onClick={() => setExcelDialogOpen(false)}
                  aria-label="Excel penceresini kapat"
                >
                  ×
                </button>
              </header>

              <form
                className="excelReferenceForm"
                onSubmit={(event) => {
                  event.preventDefault();
                  void exportExcelReport();
                }}
              >
                <div className="excelRoomSelectionToolbar">
                  <span>
                    <strong>{selectedExcelRoomCount}</strong> /{" "}
                    {excelReferenceFields.length} oda Excel'e dahil
                  </span>
                  <div>
                    <button
                      type="button"
                      className="textButton"
                      onClick={() => selectAllExcelRooms(true)}
                      disabled={
                        selectedExcelRoomCount === excelReferenceFields.length
                      }
                    >
                      Tümünü seç
                    </button>
                    <button
                      type="button"
                      className="textButton"
                      onClick={() => selectAllExcelRooms(false)}
                      disabled={selectedExcelRoomCount === 0}
                    >
                      Temizle
                    </button>
                  </div>
                </div>
                <div className="excelReferenceList">
                  {excelReferenceFields.map((field) => {
                    const selected = Boolean(excelSelectedRooms[field.key]);
                    return (
                    <div
                      className={`excelReferenceField ${selected ? "selected" : "excluded"}`}
                      key={field.key}
                    >
                      <label className="excelRoomToggle">
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={(event) =>
                            updateExcelRoomSelection(
                              field.key,
                              event.target.checked,
                            )
                          }
                        />
                        <span aria-hidden="true" />
                        <small>Excel'e dahil et</small>
                      </label>
                      <span className="excelRoomDetails">
                        <strong>{field.roomName}</strong>
                        <small>
                          {field.hotelName} · {field.marketLabel} ·{" "}
                          {shortDate(field.checkIn)} – {shortDate(field.checkOut)} ·{" "}
                          {field.nights} gece
                        </small>
                      </span>
                      <span className="excelPriceInput">
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0.01"
                          step="0.01"
                          required={selected}
                          disabled={!selected}
                          placeholder="0,00"
                          value={excelReferencePrices[field.key] ?? ""}
                          onChange={(event) =>
                            updateExcelReferencePrice(
                              field.key,
                              event.target.value,
                            )
                          }
                          aria-label={`${field.roomName} referans fiyatı`}
                        />
                        <b>{field.currency}</b>
                      </span>
                    </div>
                    );
                  })}
                </div>

                <p className="excelReferenceHelp">
                  Yalnızca işaretli odalar dosyaya eklenir. Para birimi pazar
                  sonucundan otomatik alınır. Fiyat; 1 oda, 2 yetişkin ve seçilen
                  konaklama süresinin toplamı olmalıdır.
                </p>
                {excelPricesConfirmed && (
                  <p className="excelReferenceSuccess" role="status">
                    Excel dosyası oluşturuldu ve indirme başlatıldı. Dosyayı
                    Google Sheets ile de açabilirsiniz.
                  </p>
                )}
                {excelExportError && (
                  <p className="excelReferenceError" role="alert">
                    {excelExportError}
                  </p>
                )}
                <footer className="excelDialogActions">
                  <button
                    type="button"
                    className="secondaryButton"
                    onClick={() => setExcelDialogOpen(false)}
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    className="primaryButton"
                    disabled={!excelPricesValid || excelExporting}
                  >
                    {excelExporting ? (
                      <>
                        <span className="spinner" /> Excel hazırlanıyor…
                      </>
                    ) : (
                      <>
                        Excel dosyasını indir <Icon name="download" />
                      </>
                    )}
                  </button>
                </footer>
              </form>
            </section>
          </div>
        )}

        <footer className="workspaceFooter">
          <span>
            DGTLFACE <b>HOTEL BENCHMARK</b>
          </span>
          <span>
            {scopeCatalog.length} otel / pazar tanımı · EUR, GBP & RUB
            <span className="footerDot">·</span>Uçaksız fiyat odağı
          </span>
        </footer>
      </main>
    </div>
  );
}
