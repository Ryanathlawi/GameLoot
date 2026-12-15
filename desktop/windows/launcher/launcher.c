#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <wchar.h>
#include <stdio.h>

static void fail(const wchar_t *message) {
    MessageBoxW(NULL, message, L"GameLoot", MB_OK | MB_ICONERROR);
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE previous, PWSTR args, int show) {
    (void)instance; (void)previous; (void)show;
    wchar_t dir[MAX_PATH];
    DWORD length = GetModuleFileNameW(NULL, dir, MAX_PATH);
    if (length == 0 || length >= MAX_PATH) {
        fail(L"\x062A\x0639\x0630\x0651\x0631 \x0645\x0639\x0631\x0641\x0629 \x0645\x062C\x0644\x062F \x0627\x0644\x0628\x0631\x0646\x0627\x0645\x062C.");
        return 1;
    }
    wchar_t *slash = wcsrchr(dir, L'\\');
    if (slash) *slash = L'\0';

    wchar_t engine[MAX_PATH * 2];
    swprintf(engine, MAX_PATH * 2, L"%ls\\runtime\\gameloot-engine.exe", dir);
    if (GetFileAttributesW(engine) == INVALID_FILE_ATTRIBUTES) {
        fail(L"\x0645\x0644\x0641\x0627\x062A \x0627\x0644\x0628\x0631\x0646\x0627\x0645\x062C \x0646\x0627\x0642\x0635\x0629. \x0623\x0639\x062F \x062A\x062B\x0628\x064A\x062A\x0647.");
        return 1;
    }

    static wchar_t command[32768];
    swprintf(command, 32768, L"\"%ls\" \"%ls\\app\\main.mjs\" %ls", engine, dir, args ? args : L"");

    STARTUPINFOW startup;
    PROCESS_INFORMATION process;
    ZeroMemory(&startup, sizeof startup);
    startup.cb = sizeof startup;
    if (!CreateProcessW(engine, command, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, dir, &startup, &process)) {
        fail(L"\x062A\x0639\x0630\x0651\x0631 \x062A\x0634\x063A\x064A\x0644 \x0627\x0644\x0628\x0631\x0646\x0627\x0645\x062C.");
        return 1;
    }
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    return 0;
}
