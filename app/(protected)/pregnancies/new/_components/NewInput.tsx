"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Image from "next/image";
import CalendarPopup from "@/components/common/CalendarPopup";
import { Calendar, Info, Minus, Plus, X } from "lucide-react";
import type { FetusGender } from "@/types/pregnancy/pregnancy.type";

// NewContainer, NewSummary도 함께 쓰는 타입과 상수입니다.
export type GenderIndex = 0 | 1 | 2;

export interface BabyForm {
    id: number;
    name: string;
    gender: GenderIndex;
}

export const GENDERS = ["남아", "여아", "아직 몰라요"] as const;
export const ORDINALS = ["첫째", "둘째", "셋째", "넷째", "다섯째"] as const;
export const MAX_BABIES = 5;
// GENDERS 순서(남아, 여아, 아직 몰라요)와 맞춘 서버 값입니다.
export const GENDER_VALUES: FetusGender[] = ["MALE", "FEMALE", "UNKNOWN"];
// 태아를 추가하면 "아직 몰라요"가 선택된 상태로 시작합니다.
export const DEFAULT_GENDER: GenderIndex = 2;

// 이전 이력 값을 바꿉니다. history 순서는 [유산, 출산, 조산]입니다.
// 조산도 출산이므로 조산이 늘거나 줄면 출산도 같이 늘거나 줄고, 출산은 조산 횟수보다 적어질 수 없습니다.
export const changeHistoryValue = (history: number[], index: number, delta: number): number[] => {
    const next = [...history];
    next[index] = Math.max(0, next[index] + delta);
    // 조산이 실제로 바뀐 만큼 출산도 같이 바뀝니다.
    if (index === 2) next[1] = Math.max(0, next[1] + (next[2] - history[2]));
    if (index === 1) next[1] = Math.max(next[1], next[2]);
    return next;
};

// 임신 주수는 42주까지만 입력할 수 있습니다(43주 이상은 등록·수정 불가).
export const MAX_GESTATIONAL_WEEKS = 42;

// 마지막 생리 시작일부터 오늘까지 경과한 날짜를 임신 주·일로 계산합니다.
export const getLmpGestation = (lmp: Date): { weeks: number; days: number } => {
    const today = new Date();
    const elapsed = Math.max(
        0,
        Math.floor(
            (new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() -
                new Date(lmp.getFullYear(), lmp.getMonth(), lmp.getDate()).getTime()) /
                86_400_000,
        ),
    );
    return { weeks: Math.floor(elapsed / 7), days: elapsed % 7 };
};

// 마지막 생리 시작일로 고를 수 있는 가장 이른 날짜입니다. (오늘 기준 42주 6일 전, 이보다 이전이면 43주 이상)
export const getEarliestLmpDate = (): Date => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), today.getDate() - (MAX_GESTATIONAL_WEEKS * 7 + 6));
};

export const getLmpWeeks = (lmp: Date): number => getLmpGestation(lmp).weeks;

// 입력으로 받는 산과력 항목의 순서와 안내 문구를 등록 화면의 공통 정의로 유지합니다.
const HISTORY_META = [
    { label: "유산 경험 횟수", sub: "자연·인공 유산 포함" },
    { label: "이전 출산 횟수", sub: "출산 경험 횟수" },
    { label: "조산 경험 횟수", sub: "임신 37주 미만 출산" },
] as const;

const stepBadge = "rounded-xl bg-brand-subtle px-2.25 py-1 text-xs font-bold text-brand-text";
const fieldBox =
    "flex h-13 items-center rounded-xl border bg-surface px-4 box-border focus-within:border-primary";
const fieldInput =
    "min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-0 placeholder:text-mute-light";

const pad2 = (n: number) => String(n).padStart(2, "0");
const formatDate = (d: Date) => `${d.getFullYear()}년 ${pad2(d.getMonth() + 1)}월 ${pad2(d.getDate())}일`;

interface NewInputProps {
    // 총 임신 일수입니다.
    days: string;
    lmp: Date | null;
    babies: BabyForm[];
    history: number[];
    onDaysChange: (value: string) => void;
    onPickLmp: (date: Date) => void;
    onUpdateBaby: (id: number, patch: Partial<BabyForm>) => void;
    onAddBaby: () => void;
    onRemoveBaby: (id: number) => void;
    onChangeHistory: (index: number, delta: number) => void;
    // 수정 화면처럼 STEP 3 아래에 추가 영역이 필요할 때 사용합니다.
    children?: ReactNode;
}

// 정보 입력란 (STEP 1 임신 정보 / STEP 2 태아 정보 / STEP 3 이전 임신·출산 이력)
export default function NewInput({
    days,
    lmp,
    babies,
    history,
    onDaysChange,
    onPickLmp,
    onUpdateBaby,
    onAddBaby,
    onRemoveBaby,
    onChangeHistory,
    children,
}: NewInputProps) {
    const [calOpen, setCalOpen] = useState(false);

    // ── 달력 바깥을 클릭하거나 바깥 요소로 포커스가 이동하면 달력을 닫습니다.
    const calWrapRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!calOpen) return;
        const closeIfOutside = (e: Event) => {
            if (!calWrapRef.current?.contains(e.target as Node)) setCalOpen(false);
        };
        document.addEventListener("pointerdown", closeIfOutside);
        document.addEventListener("focusin", closeIfOutside);
        return () => {
            document.removeEventListener("pointerdown", closeIfOutside);
            document.removeEventListener("focusin", closeIfOutside);
        };
    }, [calOpen]);

    const pickLmp = (d: Date) => {
        onPickLmp(d);
        setCalOpen(false);
    };

    const toggleCal = () => setCalOpen((prev) => !prev);

    return (
        <section className="rounded-[28px] border border-line bg-surface px-10.75 pt-11 pb-10.75 shadow-[0_4px_24px_rgb(20_30_50/0.04)]">
            {/* STEP 1. 임신 정보 */}
            <div className="flex items-center gap-3">
                <span className={stepBadge}>STEP 1</span>
                <h2 className="text-[21px] font-bold">임신 정보</h2>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-4">
                <div>
                    <div className="mb-2.5 text-sm font-semibold">
                        마지막 생리 시작일 <span className="ml-2.5 text-primary">*</span>
                    </div>
                    <div ref={calWrapRef} className="relative">
                        <div
                            onClick={toggleCal}
                            className={`${fieldBox} cursor-pointer ${calOpen ? "border-primary" : "border-line"}`}>
                            <input
                                readOnly
                                value={lmp ? formatDate(lmp) : ""}
                                placeholder="YYYY년 MM월 DD일"
                                className={`${fieldInput} cursor-pointer`}
                            />
                            <span className="-mr-1.5 flex size-7 items-center justify-center rounded-lg hover:bg-surface-alt">
                                <Calendar
                                    size={16}
                                    aria-hidden="true"
                                    className={calOpen || lmp ? "text-primary" : "text-mute-light"}
                                />
                            </span>
                        </div>

                        {calOpen && (
                            <div className="absolute top-15 left-0 z-10">
                                <CalendarPopup selected={lmp} onSelect={pickLmp} minDate={getEarliestLmpDate()} />
                            </div>
                        )}
                    </div>
                </div>

                <div>
                    <div className="mb-2.5 text-sm font-semibold">
                        현재 임신 일수
                        <span className="ml-3.5 text-xs font-normal text-mute-light">(선택)</span>
                    </div>
                    <label className={`${fieldBox} border-line`}>
                        <input
                            inputMode="numeric"
                            value={days}
                            onChange={(e) => onDaysChange(e.target.value.replace(/\D/g, ""))}
                            placeholder="예: 87"
                            className={fieldInput}
                        />
                        <span className="text-[15px] text-mute">일</span>
                    </label>
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11.5px] text-mute-light">
                        <Info size={12} aria-hidden="true" />
                        임신 일수를 입력하면 주수는 자동으로 계산됩니다.
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5 text-[11.5px] text-mute-light">
                        <Info size={12} aria-hidden="true" />
                        입력값이 없을 시 마지막 생리 시작일 기준으로 자동 계산됩니다.
                    </div>
                </div>
            </div>

            <div className="my-10 h-px bg-line" />

            {/* STEP 2. 태아 정보 */}
            <div className="flex items-center gap-3">
                <span className={stepBadge}>STEP 2</span>
                <h2 className="text-[21px] font-bold">태아 정보</h2>
                <span className="ml-2 rounded-[10px] bg-brand-subtle px-2 py-0.75 text-xs font-bold text-brand-text">
                    {babies.length}명
                </span>
                <span className="text-[13px] text-mute-light">쌍둥이 이상이라면 태아를 추가해 주세요.</span>
            </div>
            <div className="mt-6.5 grid grid-cols-2 gap-4">
                {babies.map((baby, i) => (
                    <div key={baby.id} className="rounded-[20px] border border-line bg-surface-alt p-5">
                        <div className="flex items-center gap-4">
                            <Image
                                src="/assets/images/image/my/baby-image.png"
                                alt=""
                                width={64}
                                height={64}
                                className="size-16 shrink-0 rounded-full object-cover"
                            />
                            <div className="flex-1">
                                <div className="text-base font-bold">{`${ORDINALS[i] ?? `${i + 1}번째`} 태아`}</div>
                            </div>
                            {i > 0 && (
                                <button
                                    type="button"
                                    onClick={() => onRemoveBaby(baby.id)}
                                    aria-label="태아 삭제"
                                    className="flex size-9.5 items-center justify-center rounded-full border border-line bg-surface text-mute">
                                    <X size={15} />
                                </button>
                            )}
                        </div>

                        <div className="mt-5.5 mb-2.5 text-sm font-semibold">
                            태명 <span className="ml-1.5 text-primary">*</span>
                        </div>
                        <label className={`${fieldBox} ${baby.name ? "border-line" : "border-primary"}`}>
                            <input
                                value={baby.name}
                                onChange={(e) => onUpdateBaby(baby.id, { name: e.target.value })}
                                placeholder="태명을 입력해 주세요"
                                className={fieldInput}
                            />
                            {baby.name && (
                                <button
                                    type="button"
                                    onClick={() => onUpdateBaby(baby.id, { name: "" })}
                                    aria-label="태명 지우기"
                                    className="flex size-4 items-center justify-center rounded-full border-[1.5px] border-mute-light text-mute-light">
                                    <X size={9} />
                                </button>
                            )}
                        </label>

                        <div className="mt-6 mb-2.5 text-sm font-semibold">
                            성별 <span className="ml-1 text-xs font-normal text-mute-light">(선택)</span>
                        </div>
                        <div className="box-border grid h-12.5 grid-cols-3 rounded-[26px] bg-placeholder p-1">
                            {GENDERS.map((label, k) => {
                                const on = baby.gender === k;
                                return (
                                    <button
                                        key={label}
                                        type="button"
                                        onClick={() => onUpdateBaby(baby.id, { gender: k as GenderIndex })}
                                        className={`rounded-[21px] text-sm ${
                                            on
                                                ? "bg-primary font-bold text-primary-foreground shadow-[0_4px_10px_rgb(0_203_168/0.25)]"
                                                : "text-mute-light"
                                        }`}>
                                        {label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>
            <button
                type="button"
                onClick={onAddBaby}
                disabled={babies.length >= MAX_BABIES}
                className="mt-4 flex h-14.5 w-full items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-primary/50 bg-surface text-[15px] font-semibold text-brand-text disabled:opacity-50">
                <span className="flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Plus size={14} aria-hidden="true" />
                </span>
                태아 추가
            </button>

            <div className="my-10 h-px bg-line" />

            {/* STEP 3. 이전 임신·출산 이력 */}
            <div className="flex items-center gap-3">
                <span className={stepBadge}>STEP 3</span>
                <h2 className="text-[21px] font-bold">이전 임신·출산 이력</h2>
                <span className="ml-6.5 text-[13px] text-mute-light">이번 임신은 제외하고 입력해 주세요.</span>
            </div>
            <div className="mt-6.5 grid grid-cols-2 gap-4">
                {HISTORY_META.map(({ label, sub }, k) => (
                    <div
                        key={label}
                        className="box-border flex h-22 items-center rounded-[18px] border border-line pr-5 pl-5.5">
                        <div className="flex-1">
                            <div className="text-[15px] font-bold">{label}</div>
                            <div className="mt-1.75 text-[12.5px] text-mute">{sub}</div>
                        </div>
                        <div className="flex h-12 items-center gap-1.5 rounded-full border border-line px-1.5">
                            <button
                                type="button"
                                onClick={() => onChangeHistory(k, -1)}
                                disabled={history[k] <= (k === 1 ? history[2] : 0)}
                                aria-label={`${label} 감소`}
                                className="flex size-8.5 items-center justify-center rounded-full bg-placeholder text-mute-light disabled:opacity-50">
                                <Minus size={16} />
                            </button>
                            <span className="w-11.5 text-center text-base font-bold">{history[k]}회</span>
                            <button
                                type="button"
                                onClick={() => onChangeHistory(k, 1)}
                                aria-label={`${label} 증가`}
                                className="flex size-8.5 items-center justify-center rounded-full bg-brand-subtle text-primary">
                                <Plus size={18} />
                            </button>
                        </div>
                    </div>
                ))}
            </div>
            {children}
        </section>
    );
}
