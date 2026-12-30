export default function AccountMenu() {
  return (
    <div data-pz="AccountMenu">
      <button
        type="button"
        className="avatar"
        aria-label="帳號選單"
        popoverTarget="account-menu"
      >
        <span>晴</span>
      </button>
      <div id="account-menu" popover="auto" className="menu">
        <p className="menu-title">
          沈以晴<small>編輯者</small>
        </p>
        <button type="button">個人設定</button>
        <button type="button">成員管理</button>
        <button type="button">新增作品</button>
        <button type="button">語言：中文（繁體，台灣）</button>
        <button type="button">登出</button>
      </div>
    </div>
  );
}
