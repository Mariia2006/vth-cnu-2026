import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderRosterUI, isValidMatchResult, resolveHalUrl, loadRoster, transferCaptain } from './main.js';

describe('HATEOAS UI Contract Tests (ua.cdu.edu.fotius.fspm.valorant)', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <div id="auth-box"></div>
            <div id="user-select"></div>
            <div id="roster-header"></div>
            <div id="agents-grid"></div>
            <div id="hateoas-actions"></div>
        `;
    });

    it('GIVEN Roster response WITH _links.lock_in THEN renders Lock In button in DOM', () => {
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT", members: [],
            _links: { lock_in: { href: "/api/v1/rosters/r-101/lock", method: "POST" } }
        };
        renderRosterUI(mockRoster);
        const lockBtn = document.getElementById('lock-btn');
        expect(lockBtn).not.toBeNull();
        expect(lockBtn.textContent).toBe('LOCK IN ROSTER');
    });

    it("GIVEN null roster with reason 'unauthenticated' THEN shows Not Logged In prompt and pulses auth-box", () => {
        renderRosterUI(null, 'unauthenticated');
        const header = document.getElementById('roster-header');
        expect(header.textContent).toMatch(/Not Logged In/i);
        const gotoBtn = document.getElementById('goto-login-btn');
        expect(gotoBtn).not.toBeNull();
        expect(document.getElementById('auth-box').className).toMatch(/animate-pulse/);
    });

    it("GIVEN null roster with reason 'error' THEN clears any pulse and shows no login prompt", () => {
        renderRosterUI(null, 'error');
        const header = document.getElementById('roster-header');
        expect(header.innerHTML).toBe('');
        expect(document.getElementById('auth-box').className).not.toMatch(/animate-pulse/);
    });

    it('GIVEN authenticated roster THEN clears auth-box pulse left over from a prior prompt', () => {
        renderRosterUI(null, 'unauthenticated');
        expect(document.getElementById('auth-box').className).toMatch(/animate-pulse/);
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT", members: [],
            _links: {}
        };
        renderRosterUI(mockRoster);
        expect(document.getElementById('auth-box').className).not.toMatch(/animate-pulse/);
    });

    it('GIVEN ARCHIVED roster THEN renders UNARCHIVE ROSTER button', () => {
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "ARCHIVED", members: [],
            _links: { unarchive: { href: "/api/v1/rosters/r-101/unarchive", method: "POST" } }
        };
        renderRosterUI(mockRoster);
        const unarchiveBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'UNARCHIVE ROSTER');
        expect(unarchiveBtn).not.toBeNull();
        expect(unarchiveBtn.className).toContain('bg-blue-600');
    });

    it('GIVEN DRAFT roster THEN does NOT render UNARCHIVE ROSTER button', () => {
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT", members: [],
            _links: {}
        };
        renderRosterUI(mockRoster);
        const unarchiveBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'UNARCHIVE ROSTER');
        expect(unarchiveBtn).toBeUndefined();
    });

    it('GIVEN empty DRAFT roster (members: []) THEN renders 5 EMPTY slot placeholders', () => {
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT", members: [],
            _links: { self: { href: "/api/v1/rosters/r-101", method: "GET" } }
        };
        renderRosterUI(mockRoster);
        const grid = document.getElementById('agents-grid');
        expect(grid.innerHTML).toContain('SLOT #1 EMPTY');
        expect(grid.innerHTML).toContain('SLOT #5 EMPTY');
    });

    it('GIVEN roster response with MISSING members field (malformed) THEN does not crash and renders empty slots', () => {
        const malformedRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT",
            _links: { self: { href: "/api/v1/rosters/r-101", method: "GET" } }
        };
        expect(() => renderRosterUI(malformedRoster)).not.toThrow();
        expect(document.getElementById('agents-grid').innerHTML).toContain('SLOT #1 EMPTY');
    });
});

describe('Match submission result validation (no false success card)', () => {
    it('GIVEN a well-formed result THEN it is valid', () => {
        expect(isValidMatchResult({ matchId: 'm-1', deltaRR: 17, tierStatus: 'MAINTAINED' })).toBe(true);
    });

    it('GIVEN negative deltaRR THEN still valid', () => {
        expect(isValidMatchResult({ deltaRR: -12, tierStatus: 'DEMOTE' })).toBe(true);
    });

    it('GIVEN error body (no deltaRR/tierStatus) THEN invalid -> must NOT render green', () => {
        const errorBody = { _embedded: { errors: [{ message: 'Roster must be LOCKED' }] } };
        expect(isValidMatchResult(errorBody)).toBe(false);
    });

    it('GIVEN deltaRR missing or non-numeric THEN invalid', () => {
        expect(isValidMatchResult({ tierStatus: 'MAINTAINED' })).toBe(false);
        expect(isValidMatchResult({ deltaRR: 'not-a-number', tierStatus: 'MAINTAINED' })).toBe(false);
        expect(isValidMatchResult({ deltaRR: NaN, tierStatus: 'MAINTAINED' })).toBe(false);
    });

    it('GIVEN null/undefined body THEN invalid', () => {
        expect(isValidMatchResult(null)).toBe(false);
        expect(isValidMatchResult(undefined)).toBe(false);
        expect(isValidMatchResult({})).toBe(false);
    });
});

describe('resolveHalUrl (follow links, never rebuild routes)', () => {
    it('GIVEN an absolute cross-service href THEN used verbatim (frontend need not know the host)', () => {
        expect(resolveHalUrl('http://analytics.internal/api/v1/matches/submit'))
            .toBe('http://analytics.internal/api/v1/matches/submit');
        expect(resolveHalUrl('https://svc.gcp.example/submit'))
            .toBe('https://svc.gcp.example/submit');
    });

    it('GIVEN a service-relative href THEN prefixed with the roster service base', () => {
        const out = resolveHalUrl('/api/v1/rosters/r-101/lock');
        expect(out.endsWith('/api/v1/rosters/r-101/lock')).toBe(true);
        expect(out).not.toBe('/api/v1/rosters/r-101/lock'); // something was prefixed
    });
});

// тести для передачі капітанства
describe('Captain transfer HATEOAS & API handling (/rosters/{id}/captain)', () => {
    beforeEach(() => {
        localStorage.setItem('jwt_token', 'test-jwt-token');
        document.body.innerHTML = `
            <div id="env-mode-badge"></div>
            <div id="auth-box"></div>
            <div id="user-select"></div>
            <div id="roster-header"></div>
            <div id="agents-grid"></div>
            <div id="hateoas-actions"></div>
        `;
    });

    afterEach(() => {
        vi.restoreAllMocks();
        localStorage.clear();
    });

    it('GIVEN _links.transfer_captain is present THEN renders Make Captain button only for non-captain members', () => {
        const roster = {
            id: 'r-101',
            captainId: 'p-001',
            mapName: 'Ascent',
            status: 'DRAFT',
            members: [
                { slot: 1, playerId: 'p-001', playerTag: 'Alpha#001', agentKey: 'jett', roleType: 'CAPTAIN' },
                { slot: 2, playerId: 'p-002', playerTag: 'Bravo#002', agentKey: 'omen', roleType: 'PLAYER' }
            ],
            _links: {
                transfer_captain: { href: '/api/v1/rosters/r-101/captain', method: 'PUT' }
            }
        };

        renderRosterUI(roster);

        expect(document.querySelector('[data-transfer-captain="p-001"]')).toBeNull();
        const btn = document.querySelector('[data-transfer-captain="p-002"]');
        expect(btn).not.toBeNull();
        expect(btn.textContent.trim()).toBe('Make Captain');
    });

    it('GIVEN _links.transfer_captain is absent THEN does NOT render Make Captain button', () => {
        const roster = {
            id: 'r-101',
            captainId: 'p-001',
            mapName: 'Ascent',
            status: 'DRAFT',
            members: [
                { slot: 1, playerId: 'p-001', playerTag: 'Alpha#001', agentKey: 'jett', roleType: 'CAPTAIN' },
                { slot: 2, playerId: 'p-002', playerTag: 'Bravo#002', agentKey: 'omen', roleType: 'PLAYER' }
            ],
            _links: {}
        };

        renderRosterUI(roster);

        expect(document.querySelector('[data-transfer-captain]')).toBeNull();
    });

    it('GIVEN 200 OK on transferCaptain THEN calls PUT /captain and triggers Re-GET updating _links', async () => {
        const initialRoster = {
            id: 'r-101',
            captainId: 'p-001',
            mapName: 'Ascent',
            status: 'DRAFT',
            members: [
                { slot: 1, playerId: 'p-001', playerTag: 'Alpha#001', agentKey: 'jett', roleType: 'CAPTAIN' },
                { slot: 2, playerId: 'p-002', playerTag: 'Bravo#002', agentKey: 'omen', roleType: 'PLAYER' }
            ],
            _links: {
                self: { href: '/api/v1/rosters/r-101', method: 'GET' },
                transfer_captain: { href: '/api/v1/rosters/r-101/captain', method: 'PUT' }
            }
        };

        const updatedRoster = {
            ...initialRoster,
            captainId: 'p-002',
            members: [
                { slot: 1, playerId: 'p-001', playerTag: 'Alpha#001', agentKey: 'jett', roleType: 'PLAYER' },
                { slot: 2, playerId: 'p-002', playerTag: 'Bravo#002', agentKey: 'omen', roleType: 'CAPTAIN' }
            ],
            _links: {
                self: { href: '/api/v1/rosters/r-101', method: 'GET' }
            }
        };

        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce({ ok: true, status: 200, json: async () => initialRoster })
            .mockResolvedValueOnce({ ok: true, status: 200, text: async () => '' })
            .mockResolvedValueOnce({ ok: true, status: 200, json: async () => updatedRoster });

        await loadRoster();
        expect(document.querySelector('[data-transfer-captain="p-002"]')).not.toBeNull();

        await transferCaptain('p-002');

        expect(fetchMock).toHaveBeenCalledTimes(3);
        const [transferUrl, transferOptions] = fetchMock.mock.calls[1];
        expect(transferUrl).toContain('/api/v1/rosters/r-101/captain');
        expect(transferOptions.method).toBe('PUT');
        expect(JSON.parse(transferOptions.body)).toEqual({ newCaptainId: 'p-002' });

        // Після Re-GET кнопка передачі капітанства зникає
        expect(document.querySelector('[data-transfer-captain="p-002"]')).toBeNull();
    });

    it.each([
        [400, 'SELF_CAPTAIN_TRANSFER', 'newCaptainId must differ from the current captain ID'],
        [403, 'FORBIDDEN_NOT_CAPTAIN', 'Only current captain can transfer captaincy'],
        [409, 'ROSTER_LOCKED', 'Cannot transfer captain on a LOCKED or ARCHIVED roster']
    ])('GIVEN %i API error THEN displays error message and does NOT perform Re-GET', async (status, code, message) => {
        const initialRoster = {
            id: 'r-101',
            captainId: 'p-001',
            mapName: 'Ascent',
            status: 'DRAFT',
            members: [
                { slot: 1, playerId: 'p-001', playerTag: 'Alpha#001', agentKey: 'jett', roleType: 'CAPTAIN' },
                { slot: 2, playerId: 'p-002', playerTag: 'Bravo#002', agentKey: 'omen', roleType: 'PLAYER' }
            ],
            _links: {
                transfer_captain: { href: '/api/v1/rosters/r-101/captain', method: 'PUT' }
            }
        };

        const fetchMock = vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce({ ok: true, status: 200, json: async () => initialRoster })
            .mockResolvedValueOnce({
                ok: false,
                status,
                text: async () => JSON.stringify({ code, message })
            });

        await loadRoster();
        await transferCaptain('p-002');

        expect(fetchMock).toHaveBeenCalledTimes(2);
        const errorEl = document.getElementById('roster-action-error');
        expect(errorEl).not.toBeNull();
        expect(errorEl.textContent).toContain(message);
    });
});
