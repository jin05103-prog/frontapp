"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Info, Plus } from "lucide-react";
import { CalenderApiError, getCalenderDayApi, getCalenderMonthApi } from "@/api/calender/calender.api";
import { formatGestation, getTodayKey, kstDateKey, parseDateKey, shiftMonth } from "@/lib/calender";
import useGuardianView from "@/hooks/pregnancy/useGuardianView";
import usePregnancyHome from "@/hooks/pregnancy/usePregnancyHome";
import useAuthStore from "@/stores/useAuthStore";
import { useCalendarNavigationStore, type CalendarNavigationRequest } from "@/stores/useCalendarNavigationStore";
import type { CalenderFilter, CalenderScheduleResponseDTO } from "@/types/calender/calender.type";
import AllSchedulesModal from "./AllSchedulesModal";
import CalendarGrid from "./CalendarGrid";
import { CALENDAR_KINDS, FOCUS_RING } from "./calendarKinds";
import DayDetailModal from "./DayDetailModal";
import ScheduleFormModal from "./ScheduleFormModal";

type ModalState =
    | { type: "none" }
    | { type: "day" }
    | { type: "all" }
    | { type: "form"; schedule: CalenderScheduleResponseDTO | null; dateKey: string };

const FILTERS: { id: CalenderFilter; label: string }[] = [
    { id: "all", label: "전체 보기" },
    { id: "schedule", label: CALENDAR_KINDS.schedule.label },
    { id: "record", label: CALENDAR_KINDS.record.label },
    { id: "symptom", label: CALENDAR_KINDS.symptom.label },
];

const byTime = (a: CalenderScheduleResponseDTO, b: CalenderScheduleResponseDTO) =>
    new Date(a.calender_schedule_time).getTime() - new Date(b.calender_schedule_time).getTime();

const groupByDate = <T extends { date: string }>(items: T[]): Map<string, T[]> => {
    const map = new Map<string, T[]>();
    for (const item of items) map.set(item.date, [...(map.get(item.date) ?? []), item]);
    return map;
};

export default function CalendarContainer({ pregnancyId }: { pregnancyId: string }) {
    const linkedDate = useSearchParams().get("date");
    const pending = useCalendarNavigationStore((state) => state.pending);
    const calendarRequest = pending?.pregnancyId === pregnancyId ? pending : null;
    const [selection, setSelection] = useState<CalendarNavigationRequest | null>(null);

    // 같은 캘린더에 열린 상태에서도 알림을 다시 누르면 그 날짜를 선택합니다.
    if (calendarRequest && calendarRequest !== selection) {
        setSelection(calendarRequest);
    }

    useEffect(() => {
        if (calendarRequest) {
            useCalendarNavigationStore.getState().consume(calendarRequest.id);
        }
    }, [calendarRequest]);

    const selectedRequest = selection?.pregnancyId === pregnancyId ? selection : null;
    const requestedDay = linkedDate ?? selectedRequest?.date ?? null;
    return (
        <CalendarContent
            key={`${pregnancyId}:${requestedDay ?? ""}:${selectedRequest?.id ?? ""}`}
            pregnancyId={pregnancyId}
            requestedDay={requestedDay}
        />
    );
}

function CalendarContent({ pregnancyId, requestedDay }: { pregnancyId: string; requestedDay: string | null }) {
    const { readOnly, canWrite } = useGuardianView();
    const userId = useAuthStore((state) => state.user?.id);
    const sessionVersion = useAuthStore((state) => state.sessionVersion);
    const validId = /^\d+$/.test(pregnancyId) && Number(pregnancyId) > 0;
    const enabled = validId && (userId !== undefined || sessionVersion === 0);
    // 임신 주수 계산과 종료 여부 확인용 홈 정보. 실패해도 캘린더는 그대로 보여줍니다.
    const { home, isPending: homePending, ended } = usePregnancyHome(pregnancyId);
    // 종료된 임신은 첫 화면의 달을 홈 정보로 정하므로, 요청 날짜가 없으면 홈 정보가 올 때까지 월 조회를 미룹니다.
    const monthEnabled = enabled && (requestedDay !== null || !homePending);
    const canEdit = canWrite && !ended;

    const [todayKey] = useState(getTodayKey);
    const initialDay = requestedDay && /^20\d\d-\d\d-\d\d$/.test(requestedDay)
        && Number.isFinite(Date.parse(requestedDay)) && new Date(requestedDay).toISOString().slice(0, 10) === requestedDay
        ? requestedDay : todayKey;
    const [selectedKey, setSelectedKey] = useState(initialDay);
    const [view, setView] = useState(() => {
        const { year, month } = parseDateKey(initialDay);
        return { year, month };
    });
    // 종료된 임신은 처음 들어갔을 때 마지막 일정이 있던 달을 보여줍니다. (한 번만 맞춥니다)
    const [viewSynced, setViewSynced] = useState(false);
    if (!viewSynced && home) {
        setViewSynced(true);
        const lastDate = home.pregnancy_status !== "PREBIRTH" ? (home.last_schedule_date ?? home.ended_on) : null;
        if (!requestedDay && lastDate) {
            const { year, month } = parseDateKey(lastDate);
            setView({ year, month });
        }
    }
    const [filter, setFilter] = useState<CalenderFilter>("all");
    const [modal, setModal] = useState<ModalState>({ type: "none" });

    // 계정이나 로그인 세션이 바뀐 경우 이전 산모의 일정 캐시를 재사용하지 않습니다.
    const monthQuery = useQuery({
        queryKey: ["calender", "month", sessionVersion, userId, pregnancyId, view.year, view.month],
        queryFn: ({ signal }) => getCalenderMonthApi(pregnancyId, view.year, view.month, signal),
        enabled: monthEnabled,
        retry: false,
    });
    const dayQuery = useQuery({
        queryKey: ["calender", "day", sessionVersion, userId, pregnancyId, selectedKey],
        queryFn: ({ signal }) => getCalenderDayApi(pregnancyId, selectedKey, signal),
        enabled,
        retry: false,
    });
    const monthSchedules = useMemo(() => [...(monthQuery.data?.schedules ?? [])].sort(byTime), [monthQuery.data]);
    const schedulesByDate = useMemo(() => {
        const map = new Map<string, CalenderScheduleResponseDTO[]>();
        for (const schedule of monthSchedules) {
            const key = kstDateKey(schedule.calender_schedule_time);
            map.set(key, [...(map.get(key) ?? []), schedule]);
        }
        return map;
    }, [monthSchedules]);
    const recordsByDate = useMemo(() => groupByDate(monthQuery.data?.prenatal_records ?? []), [monthQuery.data]);
    const symptomsByDate = useMemo(() => groupByDate(monthQuery.data?.symptom_records ?? []), [monthQuery.data]);

    const gestationOf = (dateKey: string) =>
        home ? formatGestation(home.gestational_weeks, home.gestational_days, home.as_of_date, dateKey) : null;

    const day = dayQuery.data;
    const daySchedules = useMemo(() => [...(day?.schedules ?? [])].sort(byTime), [day]);
    const dayTotal = (day?.schedules.length ?? 0) + (day?.prenatal_records.length ?? 0) + (day?.symptom_records.length ?? 0);

    // 이웃 달의 날짜를 누르면 그 달로 넘어갑니다.
    const selectDate = (dateKey: string) => {
        const { year, month } = parseDateKey(dateKey);
        setSelectedKey(dateKey);
        setView({ year, month });
    };

    const moveMonth = (delta: number) => setView((current) => shiftMonth(current.year, current.month, delta));

    // 날짜 칸을 누르거나 오늘 버튼을 누르면 그 날짜의 일정 상세를 띄웁니다.
    const openDay = (dateKey: string) => {
        selectDate(dateKey);
        setModal({ type: "day" });
    };

    const goToday = () => openDay(todayKey);

    const openForm = (schedule: CalenderScheduleResponseDTO | null, dateKey: string) =>
        setModal({ type: "form", schedule, dateKey });

    // 어느 팝업에서 닫든 이전 팝업으로 돌아가지 않고 모두 닫습니다.
    // ModalFrame 의 effect 가 매 렌더마다 다시 돌지 않도록 참조를 고정합니다.
    const closeModal = useCallback(() => setModal({ type: "none" }), []);

    // 캘린더 박스 바깥을 누르면 선택 날짜를 오늘로 되돌립니다.
    // 팝업이 떠 있는 동안에는 등록하지 않아, 팝업 안·배경 클릭은 선택 날짜에 영향을 주지 않습니다.
    const calendarRef = useRef<HTMLElement>(null);
    const modalOpen = modal.type !== "none";
    useEffect(() => {
        if (modalOpen) return;
        const handleMouseDown = (event: MouseEvent) => {
            if (calendarRef.current && !calendarRef.current.contains(event.target as Node)) setSelectedKey(todayKey);
        };
        document.addEventListener("mousedown", handleMouseDown);
        return () => document.removeEventListener("mousedown", handleMouseDown);
    }, [modalOpen, todayKey]);

    const monthError = monthQuery.error ?? dayQuery.error;
    if (!validId || (monthError instanceof CalenderApiError && (monthError.status === 401 || monthError.status === 404))) {
        const unauthorized = monthError instanceof CalenderApiError && monthError.status === 401;
        return (
            <section role="alert" className="rounded-feed-lg border border-line p-12 text-center font-pretendard text-ink">
                <h1 className="text-xl font-bold">{unauthorized ? "로그인이 필요해요" : "임신 정보를 찾을 수 없어요"}</h1>
                <Link
                    href={unauthorized ? `/login?redirect=${encodeURIComponent(`/pregnancies/${pregnancyId}/calendars`)}` : "/my"}
                    className={`mt-6 inline-flex h-12 items-center rounded-pill bg-brand px-6 text-small font-bold text-white hover:bg-brand-hover ${FOCUS_RING}`}>
                    {unauthorized ? "로그인" : "마이페이지"}
                </Link>
            </section>
        );
    }

    return (
        <div className="font-pretendard text-ink">
            <section ref={calendarRef} aria-labelledby="calendar-heading" className="rounded-feed-lg border border-line bg-surface px-8.5 py-9">
                {/* 제목 · 월 이동 그룹(가운데) · 일정 추가하기(오른쪽 끝)를 한 줄에 둡니다. */}
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-6">
                    <div>
                        <h1 id="calendar-heading" className="text-[40px] leading-[1.4] font-extrabold">임신 케어 캘린더</h1>
                        <p className="mt-2 text-[20px] text-mute">검진, 건강 기록, 중요한 일정을 한눈에 관리해요.</p>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => moveMonth(-1)}
                            aria-label="이전 달"
                            className={`flex size-10 items-center justify-center rounded-pill bg-surface-alt text-mute hover:text-ink ${FOCUS_RING}`}>
                            <ChevronLeft size={18} aria-hidden="true" />
                        </button>
                        <p className="min-w-44 text-center text-[26px] font-bold" aria-live="polite">{view.year}년 {view.month}월</p>
                        <button
                            type="button"
                            onClick={() => moveMonth(1)}
                            aria-label="다음 달"
                            className={`flex size-10 items-center justify-center rounded-pill bg-surface-alt text-mute hover:text-ink ${FOCUS_RING}`}>
                            <ChevronRight size={18} aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            onClick={goToday}
                            className={`h-10 rounded-pill border border-line px-5 text-[20px] font-bold hover:bg-surface-alt ${FOCUS_RING}`}>
                            오늘
                        </button>
                    </div>
                    {canWrite && (
                        <button
                            type="button"
                            onClick={() => openForm(null, selectedKey)}
                            disabled={ended}
                            title={ended ? "종료된 임신에는 일정을 추가할 수 없어요." : undefined}
                            className={`flex h-15 items-center gap-2 justify-self-end rounded-pill bg-brand px-7 text-[20px] font-bold text-white hover:bg-brand-hover disabled:cursor-not-allowed disabled:bg-surface-alt disabled:text-mute-light disabled:hover:bg-surface-alt ${FOCUS_RING}`}>
                            <Plus size={18} aria-hidden="true" />
                            일정 추가하기
                        </button>
                    )}
                </div>

                <div role="tablist" aria-label="기록 종류" className="mt-8 grid grid-cols-4 rounded-pill bg-surface-alt p-1">
                    {FILTERS.map(({ id, label }) => {
                        const active = filter === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() => setFilter(id)}
                                className={`flex h-13 items-center justify-center gap-2 rounded-pill text-[20px] font-bold ${
                                    active ? "bg-brand text-white" : "text-mute hover:text-ink"
                                } ${FOCUS_RING}`}>
                                {id !== "all" && <span className={`size-2 rounded-pill ${CALENDAR_KINDS[id].dot}`} aria-hidden="true" />}
                                {label}
                            </button>
                        );
                    })}
                </div>

                <div className="mt-6">
                    <CalendarGrid
                        year={view.year}
                        month={view.month}
                        selectedKey={selectedKey}
                        todayKey={todayKey}
                        filter={filter}
                        schedulesByDate={schedulesByDate}
                        recordsByDate={recordsByDate}
                        symptomsByDate={symptomsByDate}
                        loading={monthQuery.isPending}
                        onSelect={openDay}
                    />
                    {monthQuery.isError && (
                        <p role="alert" className="mt-3 text-[20px] text-mute">
                            캘린더를 불러오지 못했어요.{" "}
                            <button type="button" onClick={() => monthQuery.refetch()} className={`font-bold text-brand-text underline ${FOCUS_RING}`}>
                                다시 시도
                            </button>
                        </p>
                    )}
                </div>
            </section>

            <p className="mt-6 flex items-center gap-2 text-[20px] text-mute">
                <Info size={16} className="shrink-0" aria-hidden="true" />
                {readOnly ? "산모의 개인 일정과 방문 일정을 확인할 수 있어요." : "개인 일정과 담당 의료진과 공유한 방문 일정을 함께 확인할 수 있어요."}
            </p>

            {modal.type === "day" && (
                <DayDetailModal
                    pregnancyId={pregnancyId}
                    dateKey={selectedKey}
                    isToday={selectedKey === todayKey}
                    gestation={gestationOf(selectedKey)}
                    filter={filter}
                    day={day}
                    loading={dayQuery.isPending}
                    error={dayQuery.isError}
                    monthSchedules={monthSchedules}
                    canWrite={canEdit}
                    onRetry={() => dayQuery.refetch()}
                    onSelectDate={selectDate}
                    onSelectSchedule={(schedule) => openForm(schedule, kstDateKey(schedule.calender_schedule_time))}
                    onShowAll={() => setModal({ type: "all" })}
                    onAdd={() => openForm(null, selectedKey)}
                    onClose={closeModal}
                />
            )}
            {modal.type === "all" && (
                <AllSchedulesModal
                    dateKey={selectedKey}
                    gestation={gestationOf(selectedKey)}
                    totalCount={dayTotal}
                    schedules={daySchedules}
                    readOnly={!canEdit}
                    onSelect={(schedule) => openForm(schedule, kstDateKey(schedule.calender_schedule_time))}
                    onClose={closeModal}
                />
            )}
            {canEdit && modal.type === "form" && (
                <ScheduleFormModal
                    key={modal.schedule?.id ?? "new"}
                    pregnancyId={pregnancyId}
                    schedule={modal.schedule}
                    dateKey={modal.dateKey}
                    gestation={gestationOf(modal.dateKey)}
                    onClose={closeModal}
                />
            )}
        </div>
    );
}
