// 팝업과 설정 페이지가 함께 쓰는 동작: 켜고 끄는 설정을 저장소와 잇고, 저장하지 못하면 알린다.
// 켜고 끄는 입력 칸에는 data-key(설정 이름)를, 딸린 설정을 묶은 <fieldset>에는 data-needs(하나라도 켜져 있어야 하는 설정 이름들)를 적는다.
(function (root) {
  'use strict';

  const { api, settings } = root.B64D;

  /** 저장하지 못하면 까닭을 알린다. */
  async function trySave(save) {
    try {
      await save();
    } catch (error) {
      root.alert(
        api.isStorageFull(error)
          ? '저장 공간이 가득 차서 저장하지 못했습니다. 쓰지 않는 차단이나 메모를 지우고 다시 해 보세요.'
          : `저장하지 못했습니다. 잠시 뒤에 다시 해 보세요.\n(${error?.message ?? error})`,
      );
    }
  }

  /**
   * 화면의 스위치를 설정과 잇고, 저장된 설정을 그린다.
   * @param {(s: object) => void} [renderMore] 스위치가 아닌 설정을 그리는 함수
   * @returns {(patch: object) => Promise<void>} 바꾼 설정을 저장하는 함수
   */
  function installSettings(renderMore = () => {}) {
    const switches = [...document.querySelectorAll('input[data-key]')];
    const dependents = [...document.querySelectorAll('fieldset[data-needs]')];
    /** 저장하고 있는 설정의 수. 그동안 읽은 값에는 방금 누른 것이 빠져 있을 수 있어 그리지 않는다. */
    let saving = 0;

    function render(s) {
      if (saving > 0) return;
      for (const input of switches) input.checked = s[input.dataset.key];
      for (const fieldset of dependents) fieldset.disabled = !fieldset.dataset.needs.split(' ').some((key) => s[key]);
      renderMore(s);
    }

    async function save(patch) {
      saving++;
      await trySave(() => settings.save(patch));
      saving--;
      render(await settings.load()); // 저장하지 못했으면 화면이 원래대로 돌아간다
    }

    // 읽는 동안 누르거나 바뀐 것을 놓치지 않게 먼저 듣기 시작한다
    for (const input of switches) {
      input.addEventListener('change', () => save({ [input.dataset.key]: input.checked }));
    }
    settings.onChange(render); // 다른 창이나 다른 기기에서 바꿨을 때
    settings.load().then(render);
    return save;
  }

  function showVersion() {
    try {
      document.getElementById('version').textContent = `v${api.version()}`;
    } catch {
      // 버전을 못 읽어도 나머지는 동작해야 한다
    }
  }

  root.B64D.ui = { trySave, installSettings, showVersion };
})(globalThis);
