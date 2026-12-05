pub struct Client { pub base: String }

pub fn fetch(url: &str, key: &str) -> Result<String, String> {
    unsafe { do_raw() };
    Ok(format!("{url}{key}"))
}

unsafe fn do_raw() {}
